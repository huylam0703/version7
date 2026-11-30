using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NotificationService.Domain.Entities;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Api.Controllers;

[ApiController]
[Route("api/notifications/push-subscriptions")]
[Authorize(Roles = "ADMIN,OPERATOR")]
public sealed class PushSubscriptionsController(NotificationDbContext database, IConfiguration configuration)
    : ControllerBase
{
    public sealed record Registration([Required, StringLength(4096)] string Token);

    [HttpPut]
    public async Task<IActionResult> Register(Registration request, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (!configuration.GetValue("Push:Enabled", false)) return StatusCode(503);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request.Token)));
        var subscription = new PushSubscription { UserId = userId, Token = request.Token, TokenHash = hash };

        // Rebinding a browser creates a new subscription ID so old jobs cannot follow it.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var current = await database.PushSubscriptions.SingleOrDefaultAsync(s => s.TokenHash == hash, cancellationToken);
        if (current?.UserId == userId) return Ok(new { current.Id });
        if (current is not null)
        {
            database.PushSubscriptions.Remove(current);
            await database.SaveChangesAsync(cancellationToken);
        }
        database.PushSubscriptions.Add(subscription);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict();
        }
        return Ok(new { subscription.Id });
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Unregister(Guid id, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        await database.PushSubscriptions.Where(s => s.Id == id && s.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        return NoContent();
    }

    private bool TryGetUserId(out Guid userId) =>
        Guid.TryParse(User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier), out userId)
        && userId != Guid.Empty;
}
