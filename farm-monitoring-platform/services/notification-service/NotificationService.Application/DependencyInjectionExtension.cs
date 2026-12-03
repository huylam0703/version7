using Farm.BuildingBlocks.Application;
using Microsoft.Extensions.DependencyInjection;

namespace NotificationService.Application;

public static class DependencyInjectionExtension
{
    public static IServiceCollection AddApplicationService(this IServiceCollection services)
        => services.AddFarmApplication(typeof(DependencyInjectionExtension).Assembly);
}
