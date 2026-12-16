namespace ALDoha.Bridge.Core.Hardware;

public sealed record AttendancePunchEvent(
    string ZkDeviceUserId,
    DateTimeOffset PunchTime,
    string? DeviceEventId);

/// <summary>
/// Pluggable attendance adapter interface (Phase 7B — Decision D-09).
/// Exact ZKTeco attendance model driver plugs in once clinic device sticker is confirmed.
/// </summary>
public interface IAttendanceAdapter
{
    string AdapterName { get; }
    Task<bool> IsConnectedAsync(CancellationToken ct = default);
    Task<IReadOnlyList<AttendancePunchEvent>> FetchRecentPunchesAsync(DateTimeOffset since, CancellationToken ct = default);
}
