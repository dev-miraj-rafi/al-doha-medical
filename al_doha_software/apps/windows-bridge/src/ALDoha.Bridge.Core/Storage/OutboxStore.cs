using Microsoft.Data.Sqlite;

namespace ALDoha.Bridge.Core.Storage;

public sealed record OutboxItem(
    string OperationId,
    string AttachmentType,
    string Source,
    string? CaseId,
    string? RegNo,
    string LocalFilePath,
    string Sha256Hex,
    string OriginalFilename,
    int RetryCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset NextRetryAt,
    string Status,
    string? LastError,
    string? SourceFilePath = null);

public sealed record BridgeAlertItem(long Id, string Level, string Message, string CreatedAt);

public sealed class OutboxStore
{
    private readonly string _connStr;
    private static readonly int[] BackoffSeconds = [5, 15, 60, 300];

    public OutboxStore(string dbPath)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(dbPath)!);
        _connStr = new SqliteConnectionStringBuilder { DataSource = dbPath }.ToString();
        Initialize();
    }

    private void Initialize()
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            CREATE TABLE IF NOT EXISTS outbox_items (
                operation_id TEXT PRIMARY KEY,
                attachment_type TEXT NOT NULL,
                source TEXT NOT NULL,
                case_id TEXT NULL,
                reg_no TEXT NULL,
                local_file_path TEXT NOT NULL,
                sha256_hex TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                retry_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                next_retry_at TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'PENDING',
                last_error TEXT NULL,
                source_file_path TEXT NULL,
                move_after_at TEXT NULL
            );
            CREATE TABLE IF NOT EXISTS watched_file_hashes (
                watched_key TEXT PRIMARY KEY,
                sha256_hex TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS bridge_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                level TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """;
        cmd.ExecuteNonQuery();

        // Non-destructive upgrade for existing bridge.db instances created before v1.2.0
        using var pragma = conn.CreateCommand();
        pragma.CommandText = "PRAGMA table_info(outbox_items)";
        bool hasSourceCol = false;
        bool hasMoveAfterCol = false;
        using (var reader = pragma.ExecuteReader())
        {
            while (reader.Read())
            {
                string col = reader.GetString(1);
                if (string.Equals(col, "source_file_path", StringComparison.OrdinalIgnoreCase))
                    hasSourceCol = true;
                else if (string.Equals(col, "move_after_at", StringComparison.OrdinalIgnoreCase))
                    hasMoveAfterCol = true;
            }
        }
        if (!hasSourceCol)
        {
            using var alter = conn.CreateCommand();
            alter.CommandText = "ALTER TABLE outbox_items ADD COLUMN source_file_path TEXT NULL";
            alter.ExecuteNonQuery();
        }
        if (!hasMoveAfterCol)
        {
            using var alter = conn.CreateCommand();
            alter.CommandText = "ALTER TABLE outbox_items ADD COLUMN move_after_at TEXT NULL";
            alter.ExecuteNonQuery();
        }
    }

    public string? GetLastSyncedHash(string watchedKey)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT sha256_hex FROM watched_file_hashes WHERE watched_key = $k";
        cmd.Parameters.AddWithValue("$k", watchedKey);
        return cmd.ExecuteScalar() as string;
    }

    public void SetLastSyncedHash(string watchedKey, string sha256Hex)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO watched_file_hashes (watched_key, sha256_hex, updated_at)
            VALUES ($k, $h, $ts)
            ON CONFLICT(watched_key) DO UPDATE SET sha256_hex = $h, updated_at = $ts
            """;
        cmd.Parameters.AddWithValue("$k", watchedKey);
        cmd.Parameters.AddWithValue("$h", sha256Hex);
        cmd.Parameters.AddWithValue("$ts", DateTimeOffset.UtcNow.ToString("O"));
        cmd.ExecuteNonQuery();
    }

    public bool HasPendingDuplicate(string attachmentType, string? regNo, string sha256Hex)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT COUNT(*) FROM outbox_items
            WHERE status = 'PENDING'
              AND attachment_type = $type
              AND COALESCE(reg_no, '') = COALESCE($reg, '')
              AND sha256_hex = $sha
            """;
        cmd.Parameters.AddWithValue("$type", attachmentType);
        cmd.Parameters.AddWithValue("$reg", (object?)regNo ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$sha", sha256Hex);
        return Convert.ToInt32(cmd.ExecuteScalar()) > 0;
    }

    public void Enqueue(
        string operationId,
        string attachmentType,
        string source,
        string? caseId,
        string? regNo,
        string localFilePath,
        string sha256Hex,
        string originalFilename,
        string? sourceFilePath = null)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        string nowIso = DateTimeOffset.UtcNow.ToString("O");
        cmd.CommandText = """
            INSERT INTO outbox_items (
                operation_id, attachment_type, source, case_id, reg_no,
                local_file_path, sha256_hex, original_filename,
                retry_count, created_at, next_retry_at, status, source_file_path
            ) VALUES (
                $op, $type, $src, $cid, $reg,
                $path, $sha, $orig,
                0, $now, $now, 'PENDING', $srcPath
            )
            """;
        cmd.Parameters.AddWithValue("$op", operationId);
        cmd.Parameters.AddWithValue("$type", attachmentType);
        cmd.Parameters.AddWithValue("$src", source);
        cmd.Parameters.AddWithValue("$cid", (object?)caseId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$reg", (object?)regNo ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$path", localFilePath);
        cmd.Parameters.AddWithValue("$sha", sha256Hex);
        cmd.Parameters.AddWithValue("$orig", originalFilename);
        cmd.Parameters.AddWithValue("$now", nowIso);
        cmd.Parameters.AddWithValue("$srcPath", (object?)sourceFilePath ?? DBNull.Value);
        cmd.ExecuteNonQuery();
    }

    public List<OutboxItem> GetDuePendingItems(DateTimeOffset now, int limit = 10)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT operation_id, attachment_type, source, case_id, reg_no,
                   local_file_path, sha256_hex, original_filename,
                   retry_count, created_at, next_retry_at, status, last_error, source_file_path
            FROM outbox_items
            WHERE status = 'PENDING' AND next_retry_at <= $now
            ORDER BY created_at ASC
            LIMIT $lim
            """;
        cmd.Parameters.AddWithValue("$now", now.ToString("O"));
        cmd.Parameters.AddWithValue("$lim", limit);

        var list = new List<OutboxItem>();
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            list.Add(new OutboxItem(
                reader.GetString(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.IsDBNull(3) ? null : reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetString(4),
                reader.GetString(5),
                reader.GetString(6),
                reader.GetString(7),
                reader.GetInt32(8),
                DateTimeOffset.Parse(reader.GetString(9)),
                DateTimeOffset.Parse(reader.GetString(10)),
                reader.GetString(11),
                reader.IsDBNull(12) ? null : reader.GetString(12),
                reader.IsDBNull(13) ? null : reader.GetString(13)));
        }
        return list;
    }

    public int GetPendingCount()
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT COUNT(*) FROM outbox_items WHERE status = 'PENDING'";
        return Convert.ToInt32(cmd.ExecuteScalar());
    }

    public void MarkSynced(string operationId)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "UPDATE outbox_items SET status = 'SYNCED', last_error = NULL, move_after_at = NULL WHERE operation_id = $op";
        cmd.Parameters.AddWithValue("$op", operationId);
        cmd.ExecuteNonQuery();
    }

    public void MarkSyncedAwaitingMove(string operationId, DateTimeOffset moveAfterAt)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "UPDATE outbox_items SET status = 'SYNCED_AWAITING_MOVE', last_error = NULL, move_after_at = $after WHERE operation_id = $op";
        cmd.Parameters.AddWithValue("$op", operationId);
        cmd.Parameters.AddWithValue("$after", moveAfterAt.ToString("O"));
        cmd.ExecuteNonQuery();
    }

    public List<OutboxItem> GetDueBackupMoves(DateTimeOffset now, int limit = 20)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT operation_id, attachment_type, source, case_id, reg_no,
                   local_file_path, sha256_hex, original_filename,
                   retry_count, created_at, next_retry_at, status, last_error, source_file_path
            FROM outbox_items
            WHERE status = 'SYNCED_AWAITING_MOVE' AND move_after_at IS NOT NULL AND move_after_at <= $now
            ORDER BY move_after_at ASC
            LIMIT $lim
            """;
        cmd.Parameters.AddWithValue("$now", now.ToString("O"));
        cmd.Parameters.AddWithValue("$lim", limit);

        var list = new List<OutboxItem>();
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            list.Add(new OutboxItem(
                reader.GetString(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.IsDBNull(3) ? null : reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetString(4),
                reader.GetString(5),
                reader.GetString(6),
                reader.GetString(7),
                reader.GetInt32(8),
                DateTimeOffset.Parse(reader.GetString(9)),
                DateTimeOffset.Parse(reader.GetString(10)),
                reader.GetString(11),
                reader.IsDBNull(12) ? null : reader.GetString(12),
                reader.IsDBNull(13) ? null : reader.GetString(13)));
        }
        return list;
    }

    public void MarkFailed(string operationId, string error)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "UPDATE outbox_items SET status = 'FAILED', last_error = $err WHERE operation_id = $op";
        cmd.Parameters.AddWithValue("$op", operationId);
        cmd.Parameters.AddWithValue("$err", error);
        cmd.ExecuteNonQuery();
    }

    public void ScheduleRetry(string operationId, int currentRetryCount, string error, bool isCaseNotFound)
    {
        int nextRetry = currentRetryCount + 1;
        // For unmatched REG. NO, retry every 30s for the first 10 attempts (5 mins), then every 2 mins
        int delaySec = isCaseNotFound
            ? (currentRetryCount < 10 ? 30 : 120)
            : BackoffSeconds[Math.Min(currentRetryCount, BackoffSeconds.Length - 1)];

        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            UPDATE outbox_items
            SET retry_count = $rc,
                next_retry_at = $next,
                last_error = $err
            WHERE operation_id = $op
            """;
        cmd.Parameters.AddWithValue("$rc", nextRetry);
        cmd.Parameters.AddWithValue("$next", DateTimeOffset.UtcNow.AddSeconds(delaySec).ToString("O"));
        cmd.Parameters.AddWithValue("$err", error);
        cmd.Parameters.AddWithValue("$op", operationId);
        cmd.ExecuteNonQuery();
    }

    public void AddAlert(string level, string message)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "INSERT INTO bridge_alerts (level, message, created_at) VALUES ($lvl, $msg, $ts)";
        cmd.Parameters.AddWithValue("$lvl", level);
        cmd.Parameters.AddWithValue("$msg", message);
        cmd.Parameters.AddWithValue("$ts", DateTimeOffset.UtcNow.ToString("O"));
        cmd.ExecuteNonQuery();
    }

    public List<BridgeAlertItem> GetRecentAlerts(int limit = 10)
    {
        using var conn = new SqliteConnection(_connStr);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT id, level, message, created_at
            FROM bridge_alerts
            ORDER BY id DESC
            LIMIT $lim
            """;
        cmd.Parameters.AddWithValue("$lim", Math.Clamp(limit, 1, 50));

        var list = new List<BridgeAlertItem>();
        using var reader = cmd.ExecuteReader();
        while (reader.Read())
        {
            list.Add(new BridgeAlertItem(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetString(3)));
        }
        return list;
    }
}
