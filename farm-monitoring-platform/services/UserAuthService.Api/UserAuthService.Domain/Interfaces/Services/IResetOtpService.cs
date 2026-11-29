using System;
using System.Collections.Generic;
using System.Text;

namespace UserAuthService.Domain.Interfaces.Services;

public interface IResetOtpService
{
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <returns></returns>
    Task<bool> AcquireCooldownAsync(string email);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <returns></returns>
    Task<string> GenerateAsync(Guid userId);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="userId"></param>
    /// <param name="otp"></param>
    /// <returns></returns>
    Task<bool> VerifyAndConsumeAsync(Guid userId, string otp);
}
