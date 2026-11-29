using System;
using System.Collections.Generic;
using System.Text;

namespace UserAuthService.Domain.Interfaces.Services;

public interface IAuthEmailService
{
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <param name="fullName"></param>
    /// <param name="otp"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    Task SendOtpAsync(string email, string fullName, string otp, CancellationToken ct = default);
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <param name="fullName"></param>
    /// <param name="password"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    Task SendNewPasswordAsync(string email, string fullName, string password, CancellationToken ct = default);
}
