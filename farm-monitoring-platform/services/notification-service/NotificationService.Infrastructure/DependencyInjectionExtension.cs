using Farm.BuildingBlocks.Abstractions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NotificationService.Application;
using NotificationService.Application.Events;
using NotificationService.Domain.Interfaces;
using NotificationService.Infrastructure.Data;
using NotificationService.Infrastructure.Services;

namespace NotificationService.Infrastructure;

public static class DependencyInjectionExtension
{
    public static IServiceCollection AddInfrastructureService(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? throw new InvalidOperationException("Chưa cấu hình ConnectionStrings:Default");

        services.AddDbContext<NotificationDbContext>(options =>
            options.UseSqlServer(connectionString));
        services.AddScoped<IUnitOfWork, NotificationUnitOfWork>();
        services.AddScoped<INotificationStore, NotificationStore>();
        services.AddScoped<IPushSubscriptionStore, PushSubscriptionStore>();

        services.AddHttpClient();
        services.AddScoped<NotificationEmailComposer>();
        services.AddScoped<INotificationRecipients, NotificationRecipients>();
        services.AddScoped<INotificationEventStore, NotificationEventStore>();
        services.AddScoped(_ => new NotificationDeliveryOptions(
            configuration["Notifications:MissionSource"] ?? "Direct",
            configuration.GetValue("Email:Enabled", false),
            configuration.GetValue("Push:Enabled", false)));
        services.AddScoped<NotificationEventProcessor>();
        services.AddHostedService<NotificationEventConsumer>();
        services.AddHostedService<NotificationEmailWorker>();
        services.AddHostedService<NotificationPushWorker>();

        return services;
    }
}
