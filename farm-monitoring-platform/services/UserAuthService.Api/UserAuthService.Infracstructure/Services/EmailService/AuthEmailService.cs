using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Mail;
using System.Text;

using Microsoft.Extensions.Configuration;

using UserAuthService.Domain.Interfaces.Services;

namespace UserAuthService.Infracstructure.Services.EmailService;

public class AuthEmailService(IConfiguration configuration) : IAuthEmailService
{
    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <param name="fullName"></param>
    /// <param name="otp"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    public Task SendOtpAsync(string email, string fullName, string otp, CancellationToken ct = default)
    {
        return SendAsync(email, "Fieldline - Password reset verification code", AuthEmailTemplates.ResetOtp(fullName, otp), ct);
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="email"></param>
    /// <param name="fullName"></param>
    /// <param name="password"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    public Task SendNewPasswordAsync(string email, string fullName, string password, CancellationToken ct = default)
    {
        return SendAsync(email, "Fieldline - Your new password", AuthEmailTemplates.NewPassword(fullName, password), ct);
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="recipient"></param>
    /// <param name="subject"></param>
    /// <param name="htmlBody"></param>
    /// <param name="ct"></param>
    /// <returns></returns>
    /// <exception cref="InvalidOperationException"></exception>
    private async Task SendAsync(string recipient, string subject, string htmlBody, CancellationToken ct)
    {
        var host = configuration["Email:Host"]?? throw new InvalidOperationException("Email host is missing.");

        var sender = configuration["Email:From"]?? throw new InvalidOperationException("Email sender is missing.");

        using var smtp = new SmtpClient(host, configuration.GetValue("Email:Port", 587))
        {
            EnableSsl = true,
            UseDefaultCredentials = false,
            Credentials = new NetworkCredential(configuration["Email:Username"], configuration["Email:Password"])
        };

        using var message = new MailMessage(new MailAddress(sender, "Fieldline Security"), new MailAddress(recipient))
        {
            Subject = subject,
            Body = htmlBody,
            IsBodyHtml = true,
            SubjectEncoding = Encoding.UTF8,
            BodyEncoding = Encoding.UTF8
        };

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);

        timeout.CancelAfter(TimeSpan.FromSeconds(30));

        await smtp.SendMailAsync(message, timeout.Token);
    }
}