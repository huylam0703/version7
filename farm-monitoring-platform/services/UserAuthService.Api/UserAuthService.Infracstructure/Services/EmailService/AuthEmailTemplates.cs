using System;
using System.Collections.Generic;
using System.Net;
using System.Text;

namespace UserAuthService.Infracstructure.Services.EmailService;

public static class AuthEmailTemplates
{
    /// <summary>
    /// 
    /// </summary>
    /// <param name="fullName"></param>
    /// <param name="otp"></param>
    /// <returns></returns>
    public static string ResetOtp(string fullName, string otp)
    {
        return Build(
            fullName,
            "Xác minh danh tính của bạn",
            "Chúng tôi đã nhận được yêu cầu đặt lại Fieldline password của bạn. Hãy sử dụng mã xác minh dưới đây để tiếp tục.",
            "MÃ XÁC MINH CỦA BẠN",
            otp,
            "Có hiệu lực trong 5 phút.",
            "Tuyệt đối không chia sẻ mã này với bất kỳ ai. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này."
        );
    }

    /// <summary>
    /// 
    /// </summary>
    /// <param name="fullName"></param>
    /// <param name="password"></param>
    /// <returns></returns>
    public static string NewPassword(string fullName, string password)
    {
        return Build(
            fullName,
            "Đặt lại mật khẩu thành công",
            "Fieldline password của bạn đã được đặt lại thành công. Hãy sử dụng mật khẩu mới dưới đây để đăng nhập.",
            "Mật khẩu mới của bạn:",
            password,
            "Hãy giữ bí mật mật khẩu này.",
            "Nếu bạn không yêu cầu thay đổi này, hãy liên hệ ngay với quản trị viên hệ thống của bạn."
        );
    }


    /// <summary>
    /// 
    /// </summary>
    /// <param name="fullName"></param>
    /// <param name="title"></param>
    /// <param name="description"></param>
    /// <param name="label"></param>
    /// <param name="value"></param>
    /// <param name="note"></param>
    /// <param name="warning"></param>
    /// <returns></returns>
    private static string Build(string fullName, string title, string description, string label, string value, string note, string warning)
    {
        return $$"""
            <!DOCTYPE html>
            <html lang="en">
            <body style="margin:0;padding:24px;background:#f0f3ef;font-family:Arial,sans-serif;color:#24332a;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td align="center">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
                    style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">

                    <tr>
                      <td align="center" style="background:#183d2c;padding:32px;color:#ffffff;">
                        <h1 style="margin:0;font-size:28px;letter-spacing:4px;">
                          FIELDLINE
                        </h1>
                        <p style="font-size:11px;color:#b8d6c2;">
                          FARM MONITORING PLATFORM
                        </p>
                      </td>
                    </tr>

                    <tr>
                      <td style="padding:32px;">
                        <h2 style="text-align:center;color:#183d2c;">
                          {{WebUtility.HtmlEncode(title)}}
                        </h2>

                        <p>Hello, {{WebUtility.HtmlEncode(fullName)}},</p>

                        <p style="line-height:1.7;">
                          {{WebUtility.HtmlEncode(description)}}
                        </p>

                        <div style="background:#edf5ef;padding:24px;text-align:center;border-radius:12px;margin:24px 0;">
                          <p style="font-size:11px;letter-spacing:2px;color:#597064;">
                            {{WebUtility.HtmlEncode(label)}}
                          </p>

                          <p style="font-family:monospace;font-size:30px;font-weight:bold;color:#246044;overflow-wrap:anywhere;">
                            {{WebUtility.HtmlEncode(value)}}
                          </p>

                          <p style="font-size:12px;color:#597064;">
                            {{WebUtility.HtmlEncode(note)}}
                          </p>
                        </div>

                        <div style="background:#fffbeb;padding:16px;border-left:3px solid #ca8a04;font-size:13px;line-height:1.6;">
                          {{WebUtility.HtmlEncode(warning)}}
                        </div>

                        <p style="margin-top:28px;">
                          Regards,<br>
                          <strong>Fieldline Security Team</strong>
                        </p>
                      </td>
                    </tr>

                    <tr>
                      <td align="center"
                          style="padding:20px;background:#f7f8f6;color:#69766c;font-size:11px;">
                        Fieldline - UAV-assisted IoT Platform<br><br>
                        Đây là email tự động. Vui lòng không phản hồi.
                      </td>
                    </tr>

                  </table>
                </td>
              </tr>
            </table>
            </body>
            </html>
        """;
    }
}
