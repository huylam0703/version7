using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NotificationService.Domain.Entities;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize(Roles = "ADMIN,OPERATOR")]
public sealed class EmailDeliveryController(NotificationDbContext database) : ControllerBase
{
    private Guid? CurrentUser => Guid.TryParse(User.FindFirstValue("sub") ??
        User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) && id != Guid.Empty ? id : null;

    [HttpGet("email-preference")]
    public async Task<IActionResult> Preference(CancellationToken ct)
    {
        if (CurrentUser is not Guid userId) return Unauthorized();
        var preference = await database.EmailPreferences.FindAsync([userId], ct);
        return Ok(new { enabled = preference?.Enabled ?? true });
    }

    [HttpPut("email-preference")]
    public async Task<IActionResult> SetPreference(PreferenceRequest request, CancellationToken ct)
    {
        if (CurrentUser is not Guid userId) return Unauthorized();
        var preference = await database.EmailPreferences.FindAsync([userId], ct);
        if (preference == null) database.EmailPreferences.Add(preference = new EmailPreference { UserId = userId });
        preference.Enabled = request.Enabled;
        await database.SaveChangesAsync(ct);
        return Ok(new { enabled = preference.Enabled });
    }

    [HttpGet("email-deliveries")]
    public async Task<IActionResult> Deliveries(CancellationToken ct)
    {
        if (CurrentUser is not Guid userId) return Unauthorized();
        return Ok(await database.NotificationEmails.AsNoTracking().Where(e => e.UserId == userId)
            .OrderByDescending(e => e.NextAttemptAt).Take(100)
            .Select(e => new { e.Id, e.Subject, e.Attempts, e.SentAt, e.FailedAt, e.LastError,
                status = e.SentAt != null ? "SMTP_ACCEPTED" : e.FailedAt != null ? "FAILED" : "PENDING" })
            .ToListAsync(ct));
    }

    [HttpGet("farms/{farmId:guid}/recipients")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Recipients(Guid farmId, CancellationToken ct) =>
        Ok(await database.FarmNotificationRecipients.Where(r => r.FarmId == farmId)
            .Select(r => r.UserId).ToListAsync(ct));

    [HttpPost("email-deliveries/{id:guid}/retry")]
    public async Task<IActionResult> Retry(Guid id, CancellationToken ct)
    {
        if (CurrentUser is not Guid userId) return Unauthorized();
        if (await database.EmailPreferences.AnyAsync(p => p.UserId == userId && !p.Enabled, ct))
            return Conflict(new { message = "Enable email notifications before retrying" });
        var changed = await database.NotificationEmails
            .Where(e => e.Id == id && e.UserId == userId && e.SentAt == null && e.FailedAt != null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(e => e.Attempts, 0)
                .SetProperty(e => e.FailedAt, (DateTime?)null).SetProperty(e => e.LastError, (string?)null)
                .SetProperty(e => e.LeaseId, (Guid?)null).SetProperty(e => e.LeaseUntil, (DateTime?)null)
                .SetProperty(e => e.NextAttemptAt, DateTime.UtcNow), ct);
        return changed == 1 ? NoContent() : NotFound();
    }

    [HttpPut("farms/{farmId:guid}/recipients/{userId:guid}")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Assign(Guid farmId, Guid userId, CancellationToken ct)
    {
        if (farmId == Guid.Empty || userId == Guid.Empty) return BadRequest();
        // Serializable transaction makes repeated/concurrent assignments idempotent.
        await using var transaction = await database.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        if (!await database.FarmNotificationRecipients.AnyAsync(r => r.FarmId == farmId && r.UserId == userId, ct))
        {
            database.FarmNotificationRecipients.Add(new FarmNotificationRecipient { FarmId = farmId, UserId = userId });
            await database.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return NoContent();
    }

    [HttpDelete("farms/{farmId:guid}/recipients/{userId:guid}")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Unassign(Guid farmId, Guid userId, CancellationToken ct)
    {
        await database.FarmNotificationRecipients.Where(r => r.FarmId == farmId && r.UserId == userId).ExecuteDeleteAsync(ct);
        return NoContent();
    }

    public sealed record PreferenceRequest(bool Enabled);
}
