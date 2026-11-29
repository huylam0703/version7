using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;

using FluentValidation;

using MediatR;

using UserAuthService.Domain.Entity;
using UserAuthService.Domain.Interfaces.Services;

namespace UserAuthService.Application.Commands.Auth;

/// <summary>
/// 
/// </summary>
public class ConfirmResetPasswordCommand : ICommand<Unit>
{
    /// <summary>
    /// 
    /// </summary>
    public string Email { get; set; } = "";
    /// <summary>
    /// 
    /// </summary>
    public string Otp { get; set; } = "";
}

/// <summary>
/// 
/// </summary>
public class ConfirmResetPasswordValidator : AbstractValidator<ConfirmResetPasswordCommand>
{
    /// <summary>
    /// 
    /// </summary>
    public ConfirmResetPasswordValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(150);
        RuleFor(x => x.Otp).NotEmpty().Matches(@"^[0-9]{6}$").WithMessage("OTP must contain 6 digits.");
    }
}

public class ConfirmResetPasswordCommandHandler : ICommandHandler<ConfirmResetPasswordCommand, Unit>
{
    /// <summary>
    /// 
    /// </summary>
    private readonly IResetOtpService _resetOtpService;

    /// <summary>
    /// 
    /// </summary>
    private readonly IAuthEmailService _authEmailService;
    /// <summary>
    /// 
    /// </summary>
    private readonly IUserService _userService;
    /// <summary>
    /// 
    /// </summary>
    private readonly IRefreshTokenService _refreshTokenService;

    /// <summary>
    /// 
    /// </summary>
    /// <param name="resetOtpService"></param>
    /// <param name="authEmailService"></param>
    /// <param name="userService"></param>
    /// <param name="refreshTokenService"></param>
    public ConfirmResetPasswordCommandHandler(IResetOtpService resetOtpService, IAuthEmailService authEmailService, IUserService userService, IRefreshTokenService refreshTokenService)
    {
        _resetOtpService = resetOtpService;
        _authEmailService = authEmailService;
        _userService = userService;
        _refreshTokenService = refreshTokenService;
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="request"></param>
    /// <param name="cancellationToken"></param>
    /// <returns></returns>
    public async Task<Result<Unit>> Handle(ConfirmResetPasswordCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await _userService.GetByEmailAsync(email);

        if (user is null || string.Equals(user.Status, UserStatus.Locked, StringComparison.OrdinalIgnoreCase))
        {
            return Error.Validation(UserAuthErrors.InvalidResetOtp, "Mã xác minh không hợp lệ hoặc đã hết hạn.");
        }

        // Kiểm tra OTP và xóa ngay nếu hợp lệ.
        var verified = await _resetOtpService.VerifyAndConsumeAsync(user.UserId, request.Otp);
        if (!verified)
        {
            return Error.Validation(UserAuthErrors.InvalidResetOtp, "Mã xác minh không hợp lệ hoặc đã hết hạn.");
        }

        // Tạo mật khẩu ngẫu nhiên.
        var newPassword = GeneratePassword();

        // Hash và cập nhật SQL Server.
        await _userService.ResetPasswordAsync(user.UserId, newPassword);

        // Thu hồi toàn bộ refresh token cũ.
        await _refreshTokenService.RevokeAllAsync(user.UserId, cancellationToken);

        // Gửi mật khẩu qua email.
        await _authEmailService.SendNewPasswordAsync(user.Email, user.FullName, newPassword, cancellationToken);

        return Result.Success();
    }

    /// <summary>
    /// 
    /// </summary>
    /// <returns></returns>
    private static string GeneratePassword()
    {
        const string chars ="ABCDEFGHJKLMNPQRSTUVWXYZ" + "abcdefghijkmnopqrstuvwxyz" + "23456789!@#$%";
        var result = new char[16];

        for (int i = 0; i < result.Length; i++)
        {
            result[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        }
        return new string(result);
    }
}