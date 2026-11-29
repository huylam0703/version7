using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

using StackExchange.Redis;

using UserAuthService.Domain.Interfaces.Services;

namespace UserAuthService.Infracstructure.Services.RedisService;

public class LoginRateLimitService : ILoginRateLimitService
{
    /// <summary>
    /// 
    /// </summary>
    private readonly IDatabase _db;

    /// <summary>
    /// 
    /// </summary>
    /// <param name="redis"></param>
    public LoginRateLimitService(IConnectionMultiplexer redis)
    {
        _db = redis.GetDatabase();
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    private static string Identity(string email)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(email.Trim().ToLowerInvariant())));
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    private static string FailKey(string email) => $"auth:login:fail:{Identity(email)}";

    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    private static string BlockKey(string email) => $"auth:login:block:{Identity(email)}";


    /// <summary>
    /// Lấy tổng số lần đăng nhập thất bại.
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public async Task<long> GetFailureCountAsync(string email)
    {
        var value = await _db.StringGetAsync(FailKey(email));

        return value.HasValue? (long)value: 0;
    }

    /// <summary>
    /// Lấy thời gian tạm chặn còn lại.
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public Task<TimeSpan?> GetBlockTimeAsync(string email)
    {
        return _db.KeyTimeToLiveAsync(BlockKey(email));
    }

    /// <summary>
    /// Ghi nhận đăng nhập thất bại và áp dụng thời gian khóa theo từng cấp độ.
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public async Task<long> RecordFailureAsync(string email)
    {
        const string script = """
            local count = tonumber(
                redis.call('GET', KEYS[1]) or '0'
            )

            if count >= 25 then
                return 25
            end

            if redis.call('EXISTS', KEYS[2]) == 1 then
                return count
            end

            count = redis.call('INCR', KEYS[1])

            redis.call('PERSIST', KEYS[1])

            local blockSeconds = 0

            if count == 5 then
                blockSeconds = 300

            elseif count == 10 then
                blockSeconds = 600

            elseif count == 15 then
                blockSeconds = 1800

            elseif count == 20 then
                blockSeconds = 3600
            end

            if blockSeconds > 0 then
                redis.call(
                    'SET',
                    KEYS[2],
                    '1',
                    'EX',
                    blockSeconds
                )
            end

            return count
            """;

        var result = await _db.ScriptEvaluateAsync(
            script,
            new RedisKey[]{
                FailKey(email), 
                BlockKey(email)
            }
        );

        return (long)result;
    }

    /// <summary>
    /// Chỉ reset bộ đếm khi tài khoản không bị chặn và chưa đạt 25 lần sai.
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public async Task<bool> TryClearAfterSuccessAsync(string email)
    {
        const string script = """
            local count = tonumber(
                redis.call('GET', KEYS[1]) or '0'
            )

            if count >= 25 then
                return 0
            end

            if redis.call('EXISTS', KEYS[2]) == 1 then
                return 0
            end

            redis.call('DEL', KEYS[1])

            return 1
            """;

        var result = await _db.ScriptEvaluateAsync(
            script,
            new RedisKey[] { 
                FailKey(email), 
                BlockKey(email) 
            }
        );

        return (long)result == 1;
    }

    /// <summary>
    /// Xóa toàn bộ trạng thái rate limiting. Sử dụng khi Administrator mở khóa tài khoản.
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    public async Task ClearAsync(string email)
    {
        await _db.KeyDeleteAsync(
            new RedisKey[]
            {
                FailKey(email),
                BlockKey(email)
            }
        );
    }
}
