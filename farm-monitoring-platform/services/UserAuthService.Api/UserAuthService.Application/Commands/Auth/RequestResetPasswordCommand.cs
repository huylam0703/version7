using System;
using System.Collections.Generic;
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
public class RequestResetPasswordCommand : ICommand<Unit>
{
    /// <summary>
    /// 
    /// </summary>
    public string Email { get; set; } = "";
}

/// <summary>
/// 
/// </summary>
public class RequestResetPasswordValidator : AbstractValidator<RequestResetPasswordCommand>
{
    /// <summary>
    /// 
    /// </summary>
    public RequestResetPasswordValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(150);
    }
}

/// <summary>
/// 
/// </summary>
public class RequestResetPasswordCommandHandler : ICommandHandler<RequestResetPasswordCommand, Unit>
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
    /// <param name="resetOtpService"></param>
    /// <param name="authEmailService"></param>
    /// <param name="userService"></param>
    public RequestResetPasswordCommandHandler(IResetOtpService resetOtpService, IAuthEmailService authEmailService, IUserService userService)
    {
        _resetOtpService = resetOtpService;
        _authEmailService = authEmailService;
        _userService = userService;
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="request"></param>
    /// <param name="cancellationToken"></param>
    /// <returns></returns>
    public async Task<Result<Unit>> Handle(RequestResetPasswordCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email
            .Trim()
            .ToLowerInvariant();

        // Giới hạn mỗi 60 giây mới được gửi lại OTP
        if (!await _resetOtpService.AcquireCooldownAsync(email))
        {
            return Error.Forbidden(UserAuthErrors.ResetCooldown, "Vui lòng chờ 60 giây để gửi thêm yêu cầu.");
        }

        var user = await _userService.GetByEmailAsync(email);

        // Không tiết lộ email có tồn tại hay không.
        if (user is null || string.Equals(user.Status, UserStatus.Locked, StringComparison.OrdinalIgnoreCase))
        {
            return Result.Success();
        }

        var otp = await _resetOtpService.GenerateAsync(user.UserId);
        await _authEmailService.SendOtpAsync(user.Email, user.FullName, otp, cancellationToken);

        return Result.Success();
    }
}
