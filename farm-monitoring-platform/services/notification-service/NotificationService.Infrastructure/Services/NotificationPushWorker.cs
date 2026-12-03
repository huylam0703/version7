using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Microsoft.EntityFrameworkCore;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Infrastructure.Services;

public sealed class NotificationPushWorker(
    IConfiguration configuration, IServiceScopeFactory scopes, ILogger<NotificationPushWorker> logger)
    : BackgroundService
{
    private const int MaxAttempts = 5;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Push:Enabled", false)) return;

        FirebaseApp? app = null;
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    app ??= FirebaseApp.Create(new AppOptions
                    {
                        Credential = await GoogleCredential.GetApplicationDefaultAsync(stoppingToken),
                        ProjectId = configuration["Push:ProjectId"]
                    }, "notification-push");
                    if (!await DeliverAsync(FirebaseMessaging.GetMessaging(app), stoppingToken))
                        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning("Push worker encountered {Error}", error.GetType().Name);
                    await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
                }
            }
        }
        finally
        {
            app?.Delete();
        }
    }

    private async Task<bool> DeliverAsync(FirebaseMessaging messaging, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
        var now = DateTime.UtcNow;
        var available = database.PushDeliveries.Where(d => d.FinishedAt == null &&
            d.NextAttemptAt <= now && (d.LeaseUntil == null || d.LeaseUntil <= now));
        await available.Where(d => d.Attempts >= MaxAttempts).ExecuteUpdateAsync(setters => setters
            .SetProperty(d => d.FinishedAt, now)
            .SetProperty(d => d.Outcome, "LeaseExpired")
            .SetProperty(d => d.LeaseUntil, (DateTime?)null)
            .SetProperty(d => d.LeaseId, (Guid?)null), cancellationToken);

        var pending = available.Where(d => d.Attempts < MaxAttempts);
        var id = await pending.OrderBy(d => d.NextAttemptAt).Select(d => (Guid?)d.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (id is null) return false;

        var lease = Guid.NewGuid();
        if (await pending.Where(d => d.Id == id).ExecuteUpdateAsync(setters => setters
            .SetProperty(d => d.LeaseId, lease)
            .SetProperty(d => d.LeaseUntil, now.AddMinutes(2))
            .SetProperty(d => d.Attempts, d => d.Attempts + 1), cancellationToken) == 0) return true;

        var claimed = database.PushDeliveries.Where(d => d.Id == id && d.LeaseId == lease);
        var job = await claimed.AsNoTracking().SingleAsync(cancellationToken);
        var token = await (from subscription in database.PushSubscriptions
                           join notification in database.Notifications on subscription.UserId equals notification.UserId
                           where subscription.Id == job.SubscriptionId && notification.Id == job.NotificationId
                           select subscription.Token).SingleOrDefaultAsync(cancellationToken);

        var outcome = "Skipped";
        var retry = false;
        if (token is not null)
        {
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                timeout.CancelAfter(TimeSpan.FromSeconds(30));
                await messaging.SendAsync(new Message
                {
                    // The web SDK's getToken returns a registration token.
#pragma warning disable CS0618
                    Token = token,
#pragma warning restore CS0618
                    Data = new Dictionary<string, string> { ["notificationId"] = job.NotificationId.ToString() },
                    Webpush = new WebpushConfig
                    {
                        Headers = new Dictionary<string, string> { ["TTL"] = "900" }
                    }
                }, timeout.Token);
                outcome = "Sent";
            }
            catch (FirebaseMessagingException error) when (error.MessagingErrorCode == MessagingErrorCode.Unregistered)
            {
                await database.PushSubscriptions.Where(s => s.Id == job.SubscriptionId)
                    .ExecuteDeleteAsync(cancellationToken);
                outcome = "Unregistered";
            }
            catch (Exception error) when (!cancellationToken.IsCancellationRequested)
            {
                var code = (error as FirebaseMessagingException)?.MessagingErrorCode;
                outcome = code?.ToString() ?? error.GetType().Name;
                retry = job.Attempts < MaxAttempts && (code is null or MessagingErrorCode.Unavailable
                    or MessagingErrorCode.Internal or MessagingErrorCode.QuotaExceeded);
                logger.LogWarning("Push delivery {DeliveryId} attempt {Attempt} ended with {Outcome}",
                    job.Id, job.Attempts, outcome);
            }
        }

        var completed = DateTime.UtcNow;
        var delay = outcome == "QuotaExceeded" ? 60 : 10;
        await claimed.ExecuteUpdateAsync(setters => setters
            .SetProperty(d => d.FinishedAt, retry ? (DateTime?)null : completed)
            .SetProperty(d => d.NextAttemptAt, completed.AddSeconds(delay * Math.Pow(2, job.Attempts - 1)))
            .SetProperty(d => d.Outcome, outcome)
            .SetProperty(d => d.LeaseId, (Guid?)null)
            .SetProperty(d => d.LeaseUntil, (DateTime?)null), cancellationToken);
        return true;
    }
}
