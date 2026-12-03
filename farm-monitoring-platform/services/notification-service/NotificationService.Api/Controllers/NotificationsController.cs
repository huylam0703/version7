
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NotificationService.Domain.Dtos;
using MediatR;
using NotificationService.Application.Commands;
using NotificationService.Application.Queries;

namespace NotificationService.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize]
public class NotificationsController(ISender sender) : ControllerBase
{
    private const string InboxRoles = "ADMIN,OPERATOR";

    private Guid? GetCurrentUserId()
    {
        var value = User.FindFirst("sub")?.Value
            ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;

        return Guid.TryParse(value, out var userId) && userId != Guid.Empty
            ? userId
            : null;
    }

    // 1. Kiểm tra JWT
    [HttpGet("test-auth")]
    [ProducesResponseType<NotificationAuthResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public ActionResult<NotificationAuthResponse> TestAuth()
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        return Ok(new NotificationAuthResponse("JWT authentication successful", userId.Value));
    }

    // 2. Lấy danh sách thông báo của người dùng
    [HttpGet("me")]
    [Authorize(Roles = InboxRoles)]
    [ProducesResponseType<NotificationResponse[]>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<NotificationResponse[]>> GetMyNotifications(
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        var notifications = (await sender.Send(new GetMyNotificationsQuery(userId.Value), cancellationToken)).Value;

        return Ok(notifications);
    }

    // 3. Đếm số thông báo chưa đọc
    [HttpGet("unread-count")]
    [Authorize(Roles = InboxRoles)]
    [ProducesResponseType<UnreadCountResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<UnreadCountResponse>> GetUnreadCount(
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        var count = (await sender.Send(new GetUnreadCountQuery(userId.Value), cancellationToken)).Value;

        return Ok(new UnreadCountResponse(count));
    }

    // 4. Tạo thông báo (chỉ ADMIN)
    [HttpPost]
    [Authorize(Roles = "ADMIN")]
    [ProducesResponseType<NotificationCreatedResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<NotificationCreatedResponse>> CreateNotification(
        [FromBody] CreateNotificationDto dto,
        CancellationToken cancellationToken)
    {
        if (GetCurrentUserId() == null)
            return Unauthorized();

        var command = new CreateNotificationCommand(dto.UserId, dto.Title, dto.Message, dto.Type);
        var result = await sender.Send(command, cancellationToken);
        if (result.Error?.Details is { } details)
        {
            foreach (var (field, messages) in details)
            {
                foreach (var message in messages)
                    ModelState.AddModelError(field, message);
            }

            return ValidationProblem(ModelState);
        }

        return StatusCode(StatusCodes.Status201Created,
            new NotificationCreatedResponse("Tạo thông báo thành công", result.Value));
    }

    // 5. Đánh dấu một thông báo đã đọc
    [HttpPatch("{id:guid}/read")]
    [Authorize(Roles = InboxRoles)]
    [ProducesResponseType<NotificationReadResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<NotificationReadResponse>> MarkAsRead(
        Guid id,
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        var updated = (await sender.Send(new MarkNotificationAsReadCommand(id, userId.Value), cancellationToken)).Value;

        if (!updated)
            return Problem(statusCode: 404, title: "Không tìm thấy thông báo.");

        return Ok(new NotificationReadResponse("Đã đánh dấu đã đọc"));
    }

    // 6. Đánh dấu tất cả thông báo đã đọc
    [HttpPatch("read-all")]
    [Authorize(Roles = InboxRoles)]
    [ProducesResponseType<NotificationsReadResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<NotificationsReadResponse>> MarkAllAsRead(
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        var count = (await sender.Send(new MarkAllNotificationsAsReadCommand(userId.Value), cancellationToken)).Value;

        return Ok(new NotificationsReadResponse("Đã đánh dấu tất cả đã đọc", count));
    }

    // 7. Xóa một thông báo
    [HttpDelete("{id:guid}")]
    [Authorize(Roles = InboxRoles)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteNotification(
        Guid id,
        CancellationToken cancellationToken)
    {
        var userId = GetCurrentUserId();

        if (userId == null)
            return Unauthorized();

        var deleted = (await sender.Send(new DeleteNotificationCommand(id, userId.Value), cancellationToken)).Value;

        if (!deleted)
            return Problem(statusCode: 404, title: "Không tìm thấy thông báo.");

        return NoContent();
    }
}
