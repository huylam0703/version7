using System;
using System.Collections.Generic;
using System.Text;

using Farm.BuildingBlocks.Abstractions;

using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

using StackExchange.Redis;

using UserAuthService.Domain.Interfaces.Services;
using UserAuthService.Domain.Interfaces.Utilities;
using UserAuthService.Domain.Settings;
using UserAuthService.Infracstructure.Database;
using UserAuthService.Infracstructure.Services;
using UserAuthService.Infracstructure.Services.EmailService;
using UserAuthService.Infracstructure.Services.RedisService;
using UserAuthService.Infracstructure.Services.UserService;
using UserAuthService.Infracstructure.Ultilities;

using static UserAuthService.Infracstructure.Ultilities.JwtHelper;

namespace UserAuthService.Infracstructure;

public static class DependencyInjectionExtension
{
    /// <summary>
    /// Đăng ký DI cho service liftime
    /// </summary>
    /// <param name="services"></param>
    /// <returns></returns>
    public static IServiceCollection AddInfrastructureService(this IServiceCollection services)
    {
        //DI
        services.AddSingleton<IQuery, SqlServer>();

        services.AddSingleton<JwtKeyProvider>();
        services.AddSingleton<IJwtService, JwtService>();
        services.AddSingleton<IHashUtilities, HashUtilities>();
        services.AddSingleton<IServiceClientStore, ConfigServiceClientStore>();
        services.AddSingleton<IRefreshTokenService, RefreshTokenService>();
        services.AddSingleton<ISimulatorClientService, SimulatorClientService>();
        services.AddSingleton<ILoginRateLimitService, LoginRateLimitService>();
        services.AddSingleton<IResetOtpService, ResetOtpService>();

        services.AddScoped<DbInitializer>();
        services.AddScoped<IUserService, UserService>();
        services.AddScoped<IUnitOfWork, NoOpUnitOfWork>();
        services.AddScoped<IAuthEmailService, AuthEmailService>();


        services.AddSingleton<IConnectionMultiplexer>(sp =>
        {
            var configuration =
                sp.GetRequiredService<IConfiguration>();

            var connectionString =
                configuration["Redis:ConnectionString"]
                ?? throw new InvalidOperationException(
                    "Redis connection string is missing.");

            return ConnectionMultiplexer.Connect(connectionString);
        });
        return services;
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="app"></param>
    /// <returns></returns>
    public static IApplicationBuilder UseCorePackageBuilder(this IApplicationBuilder app)
    {
        var serviceProvider = app.ApplicationServices.GetRequiredService<IServiceProvider>();
        var coreAppSettings = serviceProvider.GetService<IOptions<CoreAppSetting>>();


        return app;
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="services"></param>
    /// <returns></returns>
    public static async Task InitializeUserAuthDatabaseAsync(this IServiceProvider services)
    {
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<DbInitializer>().RunAsync();
    }
}
