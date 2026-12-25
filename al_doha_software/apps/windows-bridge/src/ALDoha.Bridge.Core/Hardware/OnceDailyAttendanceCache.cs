namespace ALDoha.Bridge.Core.Hardware;

/// <summary>
/// Thread-safe per-employee once-daily attendance cache (Asia/Dhaka UTC+6)
/// synchronized from the central server's heartbeat and attendance-batch responses.
/// Allows unrestricted multi-PC Bridge deployments without re-sending punches for
/// staff already marked PRESENT today by another PC.
/// </summary>
public sealed class OnceDailyAttendanceCache
{
    private static readonly TimeSpan DhakaOffset = TimeSpan.FromHours(6);
    private readonly object _gate = new();
    private string _currentDhakaDate = "";
    private readonly HashSet<string> _markedZkIds = new(StringComparer.OrdinalIgnoreCase);

    public static string ToDhakaDate(DateTimeOffset timestamp)
    {
        return timestamp.ToOffset(DhakaOffset).ToString("yyyy-MM-dd");
    }

    public string CurrentDhakaDate
    {
        get
        {
            lock (_gate) return _currentDhakaDate;
        }
    }

    public int MarkedCount
    {
        get
        {
            lock (_gate) return _markedZkIds.Count;
        }
    }

    public void UpdateFromServer(string dhakaDate, IEnumerable<string>? markedZkIds)
    {
        if (string.IsNullOrWhiteSpace(dhakaDate)) return;
        string normalizedDate = dhakaDate.Trim();

        lock (_gate)
        {
            if (!string.Equals(_currentDhakaDate, normalizedDate, StringComparison.Ordinal))
            {
                _markedZkIds.Clear();
                _currentDhakaDate = normalizedDate;
            }

            if (markedZkIds is null) return;
            foreach (var rawId in markedZkIds)
            {
                var trimmed = rawId?.Trim();
                if (!string.IsNullOrEmpty(trimmed))
                {
                    _markedZkIds.Add(trimmed);
                }
            }
        }
    }

    public void MarkLocally(string zkUserId, string dhakaDate)
    {
        if (string.IsNullOrWhiteSpace(zkUserId) || string.IsNullOrWhiteSpace(dhakaDate)) return;
        string normalizedDate = dhakaDate.Trim();

        lock (_gate)
        {
            if (string.CompareOrdinal(normalizedDate, _currentDhakaDate) > 0)
            {
                _markedZkIds.Clear();
                _currentDhakaDate = normalizedDate;
            }
            else if (!string.Equals(normalizedDate, _currentDhakaDate, StringComparison.Ordinal))
            {
                return;
            }

            _markedZkIds.Add(zkUserId.Trim());
        }
    }

    public bool IsMarked(string zkUserId, DateTimeOffset punchTimeUtc)
    {
        if (string.IsNullOrWhiteSpace(zkUserId)) return false;
        string punchDate = ToDhakaDate(punchTimeUtc);

        lock (_gate)
        {
            return string.Equals(punchDate, _currentDhakaDate, StringComparison.Ordinal) &&
                   _markedZkIds.Contains(zkUserId.Trim());
        }
    }

    /// <summary>
    /// Orders punches chronologically, skips any employee already closed for the
    /// tracked Dhaka date on the server, and deduplicates multiple punches for the
    /// same (ZkDeviceUserId, dhakaDate) within the batch to the earliest punch.
    /// </summary>
    public IReadOnlyList<AttendancePunchEvent> FilterUnmarkedPunches(IEnumerable<AttendancePunchEvent> punches)
    {
        var result = new List<AttendancePunchEvent>();
        var seenInBatch = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        lock (_gate)
        {
            foreach (var punch in punches.OrderBy(p => p.PunchTime))
            {
                var zkId = punch.ZkDeviceUserId?.Trim();
                if (string.IsNullOrEmpty(zkId)) continue;

                string punchDate = ToDhakaDate(punch.PunchTime);
                if (string.Equals(punchDate, _currentDhakaDate, StringComparison.Ordinal) &&
                    _markedZkIds.Contains(zkId))
                {
                    continue;
                }

                string batchKey = $"{zkId}|{punchDate}";
                if (!seenInBatch.Add(batchKey))
                {
                    continue;
                }

                result.Add(punch);
            }
        }

        return result;
    }
}
