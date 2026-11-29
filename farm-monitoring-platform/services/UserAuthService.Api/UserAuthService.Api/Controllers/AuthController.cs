using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Web;

using MediatR;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using UserAuthService.Application;
using UserAuthService.Application.Commands.Auth;

namespace UserAuthService.Api.Controllers
{
    [ApiController]
    [Route("api/v1/auth")]
    public class AuthController : ControllerBase
    {
        private readonly ISender _mediator;

        public AuthController(ISender mediator)
        {
            _mediator = mediator;
        }

        #region Commands
        /// <summary>
        /// Đăng nhập (UC01). Trả access token có hiệu lực theo CoreAppSetting:Jwt:ExpireTime (mặc định 7 ngày).
        /// </summary>
        [HttpPost("login")]
        [AllowAnonymous]
        public async Task<IActionResult> LoginAsync([FromBody] LoginCommand command, CancellationToken ct)
        {
            var result = await _mediator.Send(command, ct);

            var response = result.ToActionResult(
                message: "Đăng nhập thành công.");

            if (result.IsFailure && result.Error!.Code == UserAuthErrors.TooManyLoginAttempts && response is ObjectResult objectResult)
            {
                objectResult.StatusCode = StatusCodes.Status429TooManyRequests;
            }

            return response;
        }

        /// <summary>
        /// 
        /// </summary>
        /// <param name="command"></param>
        /// <param name="ct"></param>
        /// <returns></returns>
        [HttpPost("refresh")]
        [AllowAnonymous]
        public async Task<IActionResult> RefreshAsync([FromBody] RefreshTokenCommand command, CancellationToken ct)
        {
            var result = await _mediator.Send(command, ct);
            return result.ToActionResult(message: "Làm mới token thành công.");
        }

        /// <summary>
        /// Đăng xuất: thu hồi refresh token. Access token hết hạn sau tối đa 30 phút
        /// </summary>
        /// <param name="command"></param>
        /// <param name="ct"></param>
        /// <returns></returns>
        [HttpPost("logout")]
        [AllowAnonymous] 
        public async Task<IActionResult> LogoutAsync([FromBody] LogoutCommand command, CancellationToken ct)
        {
            var result = await _mediator.Send(command, ct);
            return result.ToActionResult(message: "Đăng xuất thành công.");
        }


        /// <summary>
        /// Yêu cầu OTP đặt lại mật khẩu.
        /// </summary>
        /// <param name="command"></param>
        /// <param name="ct"></param>
        /// <returns></returns>
        [HttpPost("forgot-password")]
        [AllowAnonymous]
        public async Task<IActionResult> ForgotPasswordAsync([FromBody] RequestResetPasswordCommand command, CancellationToken ct)
        {
            var result = await _mediator.Send(command, ct);
            var response = result.ToActionResult(message: "Nếu tài khoản tồn tại, một mã xác minh sẽ được gửi đi.");

            if (result.IsFailure && result.Error!.Code == UserAuthErrors.ResetCooldown && response is ObjectResult objectResult)
            {
                objectResult.StatusCode = StatusCodes.Status429TooManyRequests;
            }
            return response;
        }

        /// <summary>
        /// Xác thực OTP và đặt lại mật khẩu
        /// </summary>
        /// <param name="command"></param>
        /// <param name="ct"></param>
        /// <returns></returns>
        [HttpPost("reset-password")]
        [AllowAnonymous]
        public async Task<IActionResult> ResetPasswordAsync([FromBody] ConfirmResetPasswordCommand command, CancellationToken ct)
        {
            var result = await _mediator.Send(command, ct);
            return result.ToActionResult(message: "Mật khẩu mới đã được gửi đến email của bạn.");
        }
        #endregion
    }
}
