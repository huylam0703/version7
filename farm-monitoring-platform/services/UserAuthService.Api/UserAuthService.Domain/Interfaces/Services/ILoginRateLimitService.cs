using System;
using System.Collections.Generic;
using System.Text;

namespace UserAuthService.Domain.Interfaces.Services;

/// <summary>
/// 
/// </summary>
public interface ILoginRateLimitService
{
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task<long> GetFailureCountAsync(string email);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task<TimeSpan?> GetBlockTimeAsync(string email);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task<long> RecordFailureAsync(string email);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task<bool> TryClearAfterSuccessAsync(string email);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task ClearAsync(string email);
}
