"""Add multipart attachment support to Jessica's installed Zalo adapter."""
from pathlib import Path
import sys

target = Path(sys.argv[1])
source = target.read_text()
if "async def _send_local_attachment(" in source:
    raise SystemExit("Zalo attachment support is already installed")
source = source.replace("import logging\n", "import logging\nimport mimetypes\nimport stat\n", 1)
old_post = '    async def _post(self, endpoint: str, data: dict = None) -> dict:'
assert source.count(old_post) == 1
source = source.replace(old_post, '    async def _post(self, endpoint: str, data: dict = None, *, files=None) -> dict:')
old_request = '            resp = await self._client.post(url, json=data or {})'
assert source.count(old_request) == 1
source = source.replace(old_request, '''            if files is None:
                resp = await self._client.post(url, json=data or {})
            else:
                resp = await self._client.post(url, data=data, files=files)''')
old_image = '    async def send_image(self, chat_id: str, image_url: str, caption: str = "") -> SendResult:'
assert source.count(old_image) == 1
source = source.replace(old_image, '''    async def _send_local_attachment(self, chat_id, path, caption, *, photo, reply_to, metadata):
        source = Path(path)
        outbox = Path("/home/pc/jessica-webui/outbox")
        docs = {".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp",
                ".rtf", ".txt", ".csv", ".zip", ".rar", ".7z", ".gz", ".png", ".jpg", ".jpeg",
                ".gif", ".webp", ".mp3", ".m4a", ".aac", ".wav", ".mp4", ".mov"}
        photos = {".jpeg", ".jpg", ".png", ".webp"}
        suffix = source.suffix.lower()
        image_folders = {Path("/home/pc/Downloads"), Path("/home/pc/jessica-webui/saved-images")}
        allowed_folder = source.parent == outbox or (source.parent in image_folders and suffix in photos | {".gif"})
        if not allowed_folder or source.name.startswith(".") or suffix not in docs:
            return await self.emit_media_warning(
                chat_id, "Tệp cần nằm trong thư mục đầu ra hoặc thư mục ảnh đã lưu của Jessica, với định dạng Zalo hỗ trợ. "
                         "Với HTML hoặc định dạng khác, hãy yêu cầu Jessica đóng gói ZIP.",
                caption=caption, reply_to=reply_to, metadata=metadata)
        if not self._client:
            return SendResult(success=False, error="Not connected")
        try:
            fd = os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 50_000_000:
                    raise ValueError("Invalid or oversized attachment")
                as_photo = photo and suffix in photos and info.st_size <= 10_000_000
                endpoint, field = ("sendPhoto", "photo") if as_photo else ("sendFile", "file")
                data = {"chat_id": chat_id}
                if caption:
                    data["caption"] = caption[:MAX_MESSAGE_LENGTH]
                if not as_photo:
                    data["file_name"] = source.name
                mime = mimetypes.guess_type(source.name)[0] or "application/octet-stream"
                result = await self._client._post(endpoint, data, files={field: (source.name, stream, mime)})
            if result.get("ok"):
                return SendResult(success=True, message_id=(result.get("result") or {}).get("message_id", ""))
            logger.warning("Zalo attachment rejected: %s", result.get("error_code", "unknown"))
        except (OSError, RuntimeError, ValueError) as exc:
            logger.warning("Zalo attachment upload failed: %s", type(exc).__name__)
        return await self.emit_media_warning(
            chat_id, "Không gửi được tệp qua Zalo. Hãy kiểm tra định dạng và giới hạn 50 MB.",
            caption=caption, reply_to=reply_to, metadata=metadata)

    async def send_document(self, chat_id, file_path, caption=None, file_name=None, reply_to=None,
                            metadata=None, **kwargs):
        return await self._send_local_attachment(chat_id, file_path, caption, photo=False,
                                                 reply_to=reply_to, metadata=metadata)

    async def send_video(self, chat_id, video_path, caption=None, reply_to=None, metadata=None, **kwargs):
        return await self.send_document(chat_id, video_path, caption=caption, reply_to=reply_to, metadata=metadata)

    async def send_voice(self, chat_id, audio_path, caption=None, reply_to=None, metadata=None, **kwargs):
        return await self.send_document(chat_id, audio_path, caption=caption, reply_to=reply_to, metadata=metadata)

    async def send_image_file(self, chat_id, image_path, caption=None, reply_to=None, metadata=None, **kwargs):
        return await self._send_local_attachment(chat_id, image_path, caption, photo=True,
                                                 reply_to=reply_to, metadata=metadata)

    async def send_image(self, chat_id: str, image_url: str, caption: str = "",
                         reply_to=None, metadata=None, **kwargs) -> SendResult:''')
source = source.replace('MessageType.IMAGE', 'MessageType.PHOTO')
compile(source, str(target), 'exec')
target.write_text(source)
