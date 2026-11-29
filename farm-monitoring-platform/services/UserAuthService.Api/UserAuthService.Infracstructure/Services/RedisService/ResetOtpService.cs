using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

using Microsoft.Extensions.Configuration;

using StackExchange.Redis;

using UserAuthService.Domain.Interfaces.Services;

namespace UserAuthService.Infracstructure.Services.RedisService;

public class ResetOtpService : IResetOtpService
{
    /// <summary>
    /// 
    /// </summary>
    private readonly IDatabase _db;

    /// <summary>
    /// 
    /// </summary>
    private readonly byte[] _secret;

    /// <summary>
    /// 
    /// </summary>
    /// <param name="redis"></param>
    /// <param name="configuration"></param>
    /// <exception cref="InvalidOperationException"></exception>
    public ResetOtpService(IConnectionMultiplexer redis, IConfiguration configuration)
    {
        _db = redis.GetDatabase();

        var secret = configuration["ResetOtp:Secret"]?? throw new InvalidOperationException("ResetOtp secret is missing.");

        _secret = Convert.FromBase64String(secret);

        if (_secret.Length < 32)
        {
            throw new InvalidOperationException("ResetOtp secret phải có độ dài ít nhất là 32 bytes.");
        }
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <returns></returns>
    private static string OtpKey(Guid userId) => $"auth:reset:otp:{userId:N}";

    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <param name="otp"></param>
    /// <returns></returns>
    private string HashOtp(Guid userId, string otp)
    {
        var value = $"{userId:N}:{otp}";

        var hash = HMACSHA256.HashData(_secret, Encoding.UTF8.GetBytes(value));

        return Convert.ToHexString(hash);
    }


    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public Task<bool> AcquireCooldownAsync(string email)
    {
        var emailHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(email.Trim().ToLowerInvariant())));

        return _db.StringSetAsync($"auth:reset:cooldown:{emailHash}", "1", expiry: TimeSpan.FromSeconds(60), when: When.NotExists);
    }


    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <returns></returns>
    public async Task<string> GenerateAsync(Guid userId)
    {
        var otp = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");

        var hash = HashOtp(userId, otp);

        const string script = """
            redis.call('DEL', KEYS[1])
            redis.call('HSET', KEYS[1],
                'hash', ARGV[1],
                'attempts', 0)
            redis.call('EXPIRE', KEYS[1], 300)
            return 1
            """;

        await _db.ScriptEvaluateAsync(
            script,
            new RedisKey[] { OtpKey(userId) },
            new RedisValue[] { hash }
        );

        return otp;
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <param name="otp"></param>
    /// <returns></returns>
    public async Task<bool> VerifyAndConsumeAsync(Guid userId, string otp)
    {
        var hash = HashOtp(userId, otp);

        const string script = """
            local expected = redis.call(
                'HGET', KEYS[1], 'hash')

            if not expected then
                return 0
            end

            if expected == ARGV[1] then
                redis.call('DEL', KEYS[1])
                return 1
            end

            local attempts = redis.call(
                'HINCRBY', KEYS[1], 'attempts', 1)

            if attempts >= 5 then
                redis.call('DEL', KEYS[1])
            end

            return 0
            """;

        var result = await _db.ScriptEvaluateAsync(
            script,
            new RedisKey[] { OtpKey(userId) },
            new RedisValue[] { hash }
        );

        return (long)result == 1;
    }
}
