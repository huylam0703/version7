using System.Security.Claims;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using NotificationService.Application.Commands;
using NotificationService.Domain.Dtos;
using Microsoft.AspNetCore.Mvc;

namespace NotificationService.Api.Controllers;

[ApiController]
[Route("api/notifications/push-subscriptions")]
[Authorize(Roles = "ADMIN,OPERATOR")]
public sealed class PushSubscriptionsController(ISender sender, IConfiguration configuration)
    : ControllerBase
{
    [HttpPut]
    public async Task<IActionResult> Register(Registration request, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var allowedOrigin = configuration["Push:AllowedOrigin"];
        if (!string.IsNullOrWhiteSpace(allowedOrigin) && !string.Equals(
                Request.Headers.Origin.ToString(), allowedOrigin.TrimEnd('/'), StringComparison.OrdinalIgnoreCase))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Push registration is only available on the public application domain." });

        var result = await sender.Send(new RegisterPushSubscriptionCommand(userId, request.Token), cancellationToken);
        if (result.IsFailure) return StatusCode(StatusCodes.Status503ServiceUnavailable);
        return result.Value is Guid id ? Ok(new { Id = id }) : Conflict();
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Unregister(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        await sender.Send(new UnregisterPushSubscriptionCommand(id, userId), cancellationToken);
        return NoContent();
    }

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier), out userId)
        && userId != Guid.Empty;
}
