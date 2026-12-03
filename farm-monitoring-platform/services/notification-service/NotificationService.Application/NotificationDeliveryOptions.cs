namespace NotificationService.Application;

public class NotificationDeliveryOptions(string missionSource, bool emailEnabled, bool pushEnabled)
{
    public string MissionSource { get; } = missionSource;
    public bool EmailEnabled { get; } = emailEnabled;
    public bool PushEnabled { get; } = pushEnabled;
}
