from __future__ import annotations

import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.core.config import get_settings
from app.core.exceptions import APIError

logger = logging.getLogger(__name__)
settings = get_settings()


def send_otp_email(to_email: str, otp_code: str, purpose: str = "Đăng ký tài khoản") -> None:
    """Gửi mã OTP 6 số trực tiếp về Gmail qua SMTP."""
    if not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        raise APIError(
            "SMTP_NOT_CONFIGURED",
            "Máy chủ chưa đọc được SMTP_USER / SMTP_PASSWORD từ file .env.",
            status_code=500,
        )

    msg = MIMEMultipart("alternative")
    msg["Subject"] = f"[{otp_code}] Mã xác thực {purpose} - Nexus Market"
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_USER}>"
    msg["To"] = to_email

    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
        <h2 style="color: #4f46e5; margin-top: 0;">Nexus Market</h2>
        <p style="color: #374151; font-size: 14px;">Xin chào,</p>
        <p style="color: #374151; font-size: 14px;">
            Mã xác thực OTP cho yêu cầu <strong>{purpose}</strong> của bạn là:
        </p>
        <div style="background: #eef2ff; border: 1px dashed #6366f1; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #4338ca;">{otp_code}</span>
        </div>
        <p style="color: #6b7280; font-size: 12px;">
            Mã có hiệu lực trong vòng <strong>5 phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.
        </p>
    </div>
    """
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(settings.SMTP_USER.strip(), settings.SMTP_PASSWORD.strip())
            server.sendmail(settings.SMTP_USER.strip(), [to_email], msg.as_string())
    except smtplib.SMTPAuthenticationError as exc:
        logger.error("❌ Sai tài khoản/Mật khẩu ứng dụng Gmail: %s", exc)
        raise APIError(
            "SMTP_AUTH_FAILED",
            "Sai email hoặc Mật khẩu ứng dụng Gmail (SMTP_PASSWORD). Vui lòng kiểm tra lại.",
            status_code=500,
        )
    except Exception as exc:
        logger.error("❌ Lỗi kết nối SMTP: %s", exc)
        raise APIError(
            "SMTP_CONNECTION_ERROR",
            f"Lỗi gửi email SMTP: {exc}",
            status_code=500,
        )

    logger.info("✅ Đã gửi email OTP tới %s", to_email)