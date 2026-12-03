using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Interfaces;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Infrastructure.Services;

internal sealed class PushSubscriptionStore(NotificationDbContext database) : IPushSubscriptionStore
{
    public async Task<Guid?> RegisterAsync(Guid userId, string token, CancellationToken cancellationToken)
    {
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
        var subscription = new PushSubscription { UserId = userId, Token = token, TokenHash = hash };

        // Rebinding a browser creates a new subscription ID so old jobs cannot follow it.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var current = await database.PushSubscriptions.SingleOrDefaultAsync(s => s.TokenHash == hash, cancellationToken);
        if (current?.UserId == userId) return current.Id;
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
            return null;
        }
        return subscription.Id;
    }

    public async Task UnregisterAsync(Guid id, Guid userId, CancellationToken cancellationToken)
    {
        await database.PushSubscriptions.Where(s => s.Id == id && s.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
    }
}
