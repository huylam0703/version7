using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;

using FluentValidation;

using Microsoft.AspNetCore.Identity;

using UserAuthService.Domain.Dtos;
using UserAuthService.Domain.Dtos.Mapper;
using UserAuthService.Domain.Entity;
using UserAuthService.Domain.Interfaces.Services;
using UserAuthService.Domain.Interfaces.Utilities;

namespace UserAuthService.Application.Commands.Auth
{
    /// <summary>
    /// Đăng nhập (UC01)
    /// </summary>
    public class LoginCommand : ICommand<LoginResponse>
    {
        /// <summary>
        /// 
        /// </summary>
        public string? Email { get; set; }
        /// <summary>
        /// 
        /// </summary>
        public string Password { get; set; } = "";
    }
    /// <summary>
    /// 
    /// </summary>
    public class LoginValidator : AbstractValidator<LoginCommand>
    {
        /// <summary>
        /// 
        /// </summary>
        public LoginValidator()
        {
            RuleFor(x => x.Email)
                .NotEmpty().WithMessage("Email không được để trống.")
                .EmailAddress().WithMessage("Email không hợp lệ.");

            RuleFor(x => x.Password)
                .NotEmpty().WithMessage("Mật khẩu không được để trống.");
        }
    }

    /// <summary>
    /// 
    /// </summary>
    public class LoginCommandHandler : ICommandHandler<LoginCommand, LoginResponse>
    {
        /// <summary>
        /// 
        /// </summary>
        private readonly IUserService _userService;
        /// <summary>
        /// 
        /// </summary>
        private readonly IHashUtilities _hashUtilities;
        /// <summary>
        /// 
        /// </summary>
        private readonly IRefreshTokenService _refreshTokenService;
        /// <summary>
        /// 
        /// </summary>
        private readonly IJwtService _jwtService;

        /// <summary>
        /// 
        /// </summary>
        private readonly ILoginRateLimitService _loginRateLimitService;

        /// <summary>
        /// 
        /// </summary>
        /// <param name="users"></param>
        /// <param name="hasher"></param>
        /// <param name="jwt"></param>
        /// <param name="refreshTokenService"></param>
        public LoginCommandHandler(IUserService users, IHashUtilities hasher, IJwtService jwt, IRefreshTokenService refreshTokenService, ILoginRateLimitService loginRateLimitService)
        {
            _userService = users;
            _hashUtilities = hasher;
            _jwtService = jwt;
            _refreshTokenService = refreshTokenService;
            _loginRateLimitService = loginRateLimitService;
        }
        /// <summary>
        /// 
        /// </summary>
        /// <param name="request"></param>
        /// <param name="cancellationToken"></param>
        /// <returns></returns>
        public async Task<Result<LoginResponse>> Handle(LoginCommand request, CancellationToken cancellationToken)
        {
            var email = request.Email!.Trim().ToLowerInvariant();

            var user = await _userService.GetByEmailAsync(email);

            if (user is not null && string.Equals(user.Status, UserStatus.Locked, StringComparison.OrdinalIgnoreCase))
            {
                return Error.Forbidden(UserAuthErrors.AccountLocked, "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.");
            }

            // Kiểm tra ngưỡng khóa vĩnh viễn.
            var previousFailures = await _loginRateLimitService.GetFailureCountAsync(email);

            if (previousFailures >= 25)
            {
                if (user is not null)
                {
                    await LockAccountAsync(
                        user.UserId,
                        cancellationToken);

                    return Error.Forbidden(UserAuthErrors.AccountLocked, "Tài khoản đã bị khóa do đăng nhập sai quá nhiều lần.");
                }
                return Error.Unauthorized(UserAuthErrors.InvalidCredentials, "Email hoặc mật khẩu không đúng.");
            }

            // Kiểm tra thời gian tạm chặn trong Redis.
            var blockTime = await _loginRateLimitService.GetBlockTimeAsync(email);

            if (blockTime.HasValue)
            {
                return CreateRateLimitError(blockTime.Value);
            }

            if (user is null || !await _userService.PasswordCorrect(request.Password, user.UserId))
            {
                // Không tạo bộ đếm vĩnh viễn cho email không tồn tại trong database.
                if (user is null)
                {
                    return Error.Unauthorized(UserAuthErrors.InvalidCredentials, "Email hoặc mật khẩu không đúng.");
                }

                var failedAttempts = await _loginRateLimitService.RecordFailureAsync(email);

                // Sai 25 lần -> khóa tài khoản trong DB.
                if (failedAttempts >= 25)
                {
                    await LockAccountAsync(user.UserId, cancellationToken);

                    return Error.Forbidden(UserAuthErrors.AccountLocked, "Tài khoản đã bị khóa do đăng nhập sai 25 lần. " + "Vui lòng liên hệ quản trị viên.");
                }

                // Kiểm tra có bị tạm chặn hay không.
                var remainingTime = await _loginRateLimitService.GetBlockTimeAsync(email);

                if (remainingTime.HasValue)
                {
                    return CreateRateLimitError(remainingTime.Value);
                }

                return Error.Unauthorized(UserAuthErrors.InvalidCredentials, "Email hoặc mật khẩu không đúng.");
            }

            // Kiểm tra lại trạng thái Redis trước khi cho phép đăng nhập thành công.
            var canLogin = await _loginRateLimitService.TryClearAfterSuccessAsync(email);

            if (!canLogin)
            {
                var failureCount = await _loginRateLimitService.GetFailureCountAsync(email);

                if (failureCount >= 25)
                {
                    await LockAccountAsync(user.UserId, cancellationToken);

                    return Error.Forbidden(UserAuthErrors.AccountLocked, "Tài khoản đã bị khóa.");
                }

                var remaining = await _loginRateLimitService.GetBlockTimeAsync(email);

                return CreateRateLimitError(remaining ?? TimeSpan.Zero);
            }

            // Kiểm tra lại trạng thái tài khoản trong DB.
            var latestUser = await _userService
                .GetByIdAsync(user.UserId);

            if (latestUser is null || !string.Equals(latestUser.Status, UserStatus.Active, StringComparison.OrdinalIgnoreCase))
            {
                return Error.Forbidden(UserAuthErrors.AccountLocked, "Tài khoản không khả dụng.");
            }

            await _userService.RecordLoginAsync(latestUser.UserId);

            latestUser.LastLoginAt = DateTime.UtcNow;

            var token = _jwtService.CreateAccessToken(latestUser);

            var refresh = await _refreshTokenService
                .IssueAsync(
                    latestUser.UserId,
                    cancellationToken);

            return new LoginResponse(
                token.Token,
                "Bearer",
                token.ExpiresInSeconds,
                refresh.Token,
                refresh.ExpiresAt,
                UserMapper.ToDto(latestUser));
        }

        /// <summary>
        /// 
        /// </summary>
        /// <param name="remaining"></param>
        /// <returns></returns>
        private static Error CreateRateLimitError(TimeSpan remaining)
        {
            var seconds = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds));

            var minutes = seconds / 60;
            var remainingSeconds = seconds % 60;

            return Error.Forbidden(UserAuthErrors.TooManyLoginAttempts,$"Đăng nhập sai quá nhiều lần. " + $"Vui lòng thử lại sau " +$"{minutes:D2}:{remainingSeconds:D2}.");
        }
        
        /// <summary>
        /// 
        /// </summary>
        /// <param name="userId"></param>
        /// <param name="cancellationToken"></param>
        /// <returns></returns>
        private async Task LockAccountAsync(Guid userId, CancellationToken cancellationToken)
        {
            // Khóa tài khoản trong SQL Server.
            await _userService.SetStatusAsync(userId, UserStatus.Locked);

            // Thu hồi toàn bộ Refresh Token.
            await _refreshTokenService.RevokeAllAsync(userId, cancellationToken);
        }
    }


}


