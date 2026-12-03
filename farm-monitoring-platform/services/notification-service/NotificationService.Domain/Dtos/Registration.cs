using System.ComponentModel.DataAnnotations;

namespace NotificationService.Domain.Dtos;

public class Registration
{
    [Required, StringLength(4096)]
    public string Token { get; init; } = string.Empty;
}
