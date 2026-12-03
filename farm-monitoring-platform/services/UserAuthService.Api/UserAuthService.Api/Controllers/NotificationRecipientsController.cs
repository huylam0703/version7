using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using UserAuthService.Domain.Settings;
using UserAuthService.Infracstructure.Database;

namespace UserAuthService.Api.Controllers;

[ApiController]
[Route("internal/v1/users/notification-recipients")]
[Authorize(Roles = "SERVICE")]
public sealed class NotificationRecipientsController(IQuery query, IOptions<CoreAppSetting> options) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get()
    {
        // Only the notification service may enumerate email addresses.
        if (User.FindFirst("client_id")?.Value != "notification-service") return Forbid();
        var result = await query.QueryAsync<Recipient>(
            options.Value.ConnectionStringSetting!.UserAuthService!, """
            SELECT u.UserId, u.Email, r.Name AS Role
            FROM UA_Users u INNER JOIN UA_Roles r ON r.RoleId = u.RoleId
            WHERE u.Status = 'ACTIVE' AND r.Name IN ('ADMIN', 'OPERATOR')
            """);
        return Ok(new { result });
    }

    public sealed class Recipient
    {
        public Guid UserId { get; set; }
        public string? Email { get; set; }
        public string Role { get; set; } = "";
    }
}
