from __future__ import annotations

import io
import os
import uuid
from datetime import datetime
from typing import Any

from azure.core.exceptions import ResourceNotFoundError
from django.conf import settings
from django.db import models
from django.template.defaultfilters import filesizeformat
from django.template.loader import render_to_string
from django.utils import timezone
from django_jsonform.models.fields import JSONField
from users.models import User

from .prince import Prince
from .schema import get_answers_schema
from .statuses import ApplicationStatus


def _boolean_checkbox(value: Any) -> str:
    """Return a checkbox glyph for boolean answers in the PDF output."""
    return "✔ Yes" if value else "✗ No"


def _normalise_answer_value(question: dict[str, Any], value: Any) -> str | None:
    """Convert a stored answer value into a display string for PDF text fields.

    Returns None for empty answers so the template can render a styled placeholder.
    Grid and file questions are handled by their own builders and never reach this
    function, so only scalar, list, dict, checkbox, date, number, and empty cases 
    are covered here.
    """
    question_type = (question or {}).get("type")

    # Checkbox answers always render as a glyph regardless of truthiness.
    if isinstance(value, bool) or question_type == "checkbox":
        return _boolean_checkbox(value)

    # Absent or blank answers signal emptiness to the template via None.
    if value is None or value == "":
        return None

    # Number answers render with configured decimal precision.
    if question_type == "number" and isinstance(value, (int, float)):
        # Support both formats:
        # 1. Nested in config: question.get("config", {}).get("decimal_max_places")
        # 2. Direct on question: question.get("decimal_max_places")
        # This handles both top-level questions and grid column definitions
        decimal_max_places = (question.get("config") or {}).get("decimal_max_places")
        if decimal_max_places is None:
            decimal_max_places = question.get("decimal_max_places")
        if decimal_max_places is None or decimal_max_places < 0:
            decimal_max_places = 0
        return f"{value:.{decimal_max_places}f}"

    # Date answers render in human-readable format (e.g. "28 October 2026").
    if question_type == "date" and isinstance(value, str):
        try:
            parsed_date = datetime.strptime(value, "%Y-%m-%d")
            # Format as "day monthname year" (e.g. "28 October 2026")
            # Remove leading zero from day using lstrip
            day = str(parsed_date.day)
            return f"{day} {parsed_date.strftime('%B %Y')}"
        except (ValueError, AttributeError):
            # If parsing fails, return the original string
            return str(value)

    # Flatten list answers (e.g. multi-select) to one entry per line.
    if isinstance(value, list):
        return "\n".join(str(item) for item in value) or None

    # Flatten dict answers to "key: value" lines.
    if isinstance(value, dict):
        return "\n".join(f"{key}: {val}" for key, val in value.items()) or None

    return str(value)


def _build_grid_rows(
    question: dict[str, Any], raw_value: Any
) -> list[list[str | None]]:
    """Convert raw grid answer data into a list of cell-value rows for the PDF table.

    Each row is a list of display strings aligned to the question's column definitions.
    Missing or non-list answers return an empty list so the template renders nothing.
    Grid cells are formatted according to their column type and configuration.
    """
    if not isinstance(raw_value, list):
        return []

    grid_columns: list[dict[str, Any]] = question.get("config", {}).get("grid_columns") or []
    rows: list[list[str | None]] = []

    for row in raw_value:
        if not isinstance(row, dict):
            continue

        # Build one cell per column in definition order; normalise each cell value
        # as a simple scalar — grid cells never contain nested files or grids.
        # Pass full column definition (including decimal_max_places) for number formatting
        cells = [
            _normalise_answer_value(
                column,
                row.get(column.get("label") or "Column"),
            )
            for column in grid_columns
        ]
        rows.append(cells)

    return rows


def _build_dependent_question_parent_map(
    questions: list[dict[str, Any]],
    step_index: int,
    section_index: int,
) -> dict[str, str]:
    """Map dependent question keys to their parent question keys within one section."""
    parent_map: dict[str, str] = {}

    for question_index, question in enumerate(questions):
        walkback = (question.get("config") or {}).get("dependent_step")
        if walkback and question_index - walkback >= 0:
            question_key = f"{step_index}.{section_index}-{question_index}"
            parent_key = f"{step_index}.{section_index}-{question_index - walkback}"
            parent_map[question_key] = parent_key

    return parent_map


def _is_dependent_question_parent_value_truthy(value: Any) -> bool:
    """Return whether a parent answer should reveal dependent questions.

    Business rule: case-insensitive string "no" is explicitly treated as falsy.
    """
    if isinstance(value, str):
        return value.strip() != "" and value.strip().lower() != "no"
    return bool(value)


def _build_dependent_question_visibility_map(
    dependent_question_parent_map: dict[str, str],
    answer_values_by_question_key: dict[str, Any],
) -> dict[str, bool]:
    """Resolve dependent-question visibility for one section.

    Non-dependent questions are omitted and should default to visible.
    """
    visibility_cache: dict[str, bool] = {}

    def _compute_visibility(question_key: str) -> bool:
        if question_key in visibility_cache:
            return visibility_cache[question_key]

        parent_key = dependent_question_parent_map.get(question_key)
        if parent_key is None:
            visibility_cache[question_key] = True
            return True

        parent_value = answer_values_by_question_key.get(parent_key)
        is_parent_visible = _compute_visibility(parent_key)
        is_parent_truthy = _is_dependent_question_parent_value_truthy(parent_value)
        visibility_cache[question_key] = is_parent_visible and is_parent_truthy
        return visibility_cache[question_key]

    for question_key in dependent_question_parent_map:
        _compute_visibility(question_key)

    return visibility_cache


_EXTENSION_TO_ICON_CLASS = {
    # Must mirror getIconFromFilename in frontend/src/context/Utils.tsx.
    "pdf": "vscode-icons--file-type-pdf2",
    "doc": "vscode-icons--file-type-word",
    "docx": "vscode-icons--file-type-word",
    "xls": "vscode-icons--file-type-excel",
    "xlsx": "vscode-icons--file-type-excel",
    "png": "flat-color-icons--image-file",
    "jpg": "flat-color-icons--image-file",
    "jpeg": "flat-color-icons--image-file",
}
_DEFAULT_ICON_CLASS = "flat-color-icons--file"


def _icon_class_for_extension(extension: str) -> str:
    """Return the iconify CSS class name for a file extension.

    Matches the switch statement in getIconFromFilename (Utils.tsx) so the PDF
    and the web review page always show the same icon for a given file type.
    """
    return _EXTENSION_TO_ICON_CLASS.get(extension, _DEFAULT_ICON_CLASS)


def _build_question_item(
    question: dict[str, Any],
    answer_value: Any,
    question_index: int,
    attachments_by_key: dict[str, ApplicationAttachment],
) -> dict[str, Any]:
    """Build a template-friendly question payload for PDF rendering.

    Returns a dict keyed by the question type's expected template variables.
    Grid and file types carry structured sub-data; all other types carry a
    single normalised `value` string (or None for empty answers).
    """
    question_type = question.get("type") or "text"
    question_label = question.get("label") or f"Question {question_index + 1}"

    item: dict[str, Any] = {
        "label": question_label,
        "type": question_type,
    }

    if question_type == "grid":
        item["grid_columns"] = [
            column.get("label") or "Column"
            for column in question.get("config", {}).get("grid_columns") or []
        ]
        item["grid_rows"] = _build_grid_rows(question, answer_value)
        return item

    if question_type == "file":
        # Normalise the answer to a list of attachment keys; treat missing or
        # non-list values (e.g. unanswered questions) as an empty upload set.
        attachment_keys: list[str] = (
            answer_value if isinstance(answer_value, list) else []
        )
        image_extensions = {"jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"}
        image_files: list[dict[str, Any]] = []
        other_files: list[dict[str, Any]] = []

        for attachment_key in attachment_keys:
            attachment = attachments_by_key.get(str(attachment_key))

            if attachment is None:
                # Record a placeholder card so the reviewer knows a file was expected.
                other_files.append(
                    {
                        "name": f"Missing file ({attachment_key})",
                        "extension": "",
                        "is_image": False,
                        "file_src": "",
                        "is_missing": True,
                        "icon_class": _DEFAULT_ICON_CLASS,
                    }
                )
                continue

            name = attachment.name
            extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
            is_image = extension in image_extensions
            file_src = ""
            is_missing = False
            file_size = 0

            if is_image:
                # Determine storage backend based on configuration and access accordingly.
                # Local storage: file:// URIs for Prince; remote storage: signed URLs.
                if settings.LOCAL_MEDIA_STORAGE:
                    # Local file storage: read file directly from filesystem.
                    try:
                        file_path = attachment.file.path
                        file_size = os.path.getsize(file_path)
                        file_src = "file://" + file_path
                    except OSError:
                        is_missing = True
                        file_src = f"file://{settings.STATIC_ROOT}/images/image-not-found.png"
                else:
                    # Remote storage (Azure Blob): use signed URL and API calls.
                    try:
                        file_src = attachment.file.url
                        file_size = attachment.file.size
                    except ResourceNotFoundError:
                        is_missing = True
                        file_src = f"file://{settings.STATIC_ROOT}/images/image-not-found.png"
            else:
                # Non-image files: always try to get size without requiring path access
                # this will throw OSError or ResourceNotFoundError if the file is missing.
                try:
                    file_size = attachment.file.size
                except (OSError, ResourceNotFoundError):
                    is_missing = True

            file_item: dict[str, Any] = {
                "name": name,
                "extension": extension,
                "is_image": is_image,
                "file_src": file_src,
                "is_missing": is_missing,
                "file_size": filesizeformat(file_size),
                "icon_class": _icon_class_for_extension(extension),
            }

            # Images render inline in PDF even if missing (with placeholder).
            # Other files are listed as named cards.
            if is_image:
                image_files.append(file_item)
            else:
                other_files.append(file_item)

        # Images render inline in the PDF; other files are listed as named cards.
        item["image_files"] = image_files
        item["other_files"] = other_files
        item["files"] = image_files + other_files
        return item

    # All scalar/simple types: normalise to a display string (or None if empty).
    item["value"] = _normalise_answer_value(question, answer_value)
    return item


class Application(models.Model):
    """Model to represent an application."""

    id = models.BigAutoField(primary_key=True)
    key = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    owner = models.ForeignKey(
        "users.User",
        on_delete=models.PROTECT,
        related_name="applications",
        db_index=False,
        editable=False,
    )
    questionnaire = models.ForeignKey(
        "questionnaires.Questionnaire",
        on_delete=models.PROTECT,
        related_name="applications",
        db_index=False,
        editable=False,
    )
    status = models.CharField(
        max_length=30,
        choices=ApplicationStatus.choices,
        default=ApplicationStatus.DRAFT,
        editable=False,
    )
    document = JSONField(
        schema=get_answers_schema(),
        blank=False,
        null=False,
        editable=True,
    )
    created_at = models.DateTimeField(auto_now_add=True, editable=False)
    updated_at = models.DateTimeField(auto_now=True, editable=False)
    submitted_at = models.DateTimeField(blank=True, null=True, editable=False)

    # Create multiple column indexes for:
    # - user, status, created_at DESC
    # - questionnaire, status, created_at DESC
    class Meta:
        ordering = ("-created_at",)
        indexes = (
            models.Index(
                fields=["owner", "status", "-created_at"],
                name="apps_owner_status_idx",
            ),
            models.Index(
                fields=["questionnaire", "status", "-created_at"],
                name="apps_questionnaire_status_idx",
            ),
        )

    def __str__(self):
        return f"Application #{self.id} by {self.owner.username} for {self.questionnaire.name}"

    @property
    def internal_id(self) -> str:
        """Generate a unique human-readable identifier combining process slug, questionnaire code and application id."""
        submitted_at_suffix = (
            self.submitted_at.strftime("/%y-%m") if self.submitted_at else ""
        )
        return f"{self.questionnaire.process.slug}-{self.questionnaire.code}-{self.id}{submitted_at_suffix}"

    def has_access(self, user: User) -> bool:
        """Return True if the user may read this application.

        Two principals are permitted:
        - The application owner (always has full access to their own record).
        - A reviewer / technical officer whose groups intersect with the
          ``reviewer_groups`` of the application's process.  This mirrors the
          ``can_review`` annotation logic in ``AuthorisationProcessViewSet``.

        Note: read access does NOT imply write access.  Callers that require
        ownership for mutation (e.g. ``resume_application``) must check
        ``application.owner == request.user`` directly rather than delegating
        to this method.
        """
        if not user.is_authenticated:
            return False

        # Owners always have access to their own applications.
        if self.owner == user:
            return True

        # Reviewers may read any application that belongs to a process they
        # are authorised to review.  We use the M2M through table directly to
        # avoid loading the full AuthorisationProcess object when only the
        # group membership check is needed.
        from processes.models import (
            AuthorisationProcess,  # noqa: PLC0415 — avoid circular import at module level
        )

        is_reviewer = AuthorisationProcess.reviewer_groups.through.objects.filter(
            authorisationprocess_id=self.questionnaire.process_id,
            group_id__in=user.groups.values("id"),
        ).exists()
        return is_reviewer

    @staticmethod
    def _load_pdf_icon_css() -> str:
        """Read the pre-generated iconify CSS for file-type icons and return it
        as a safe string for inlining into the PDF template.

        Reading at call-time means no server restart is needed when the CSS is
        regenerated, and Prince never has to make an HTTP request to fetch it.
        """
        from django.contrib.staticfiles.finders import (
            find as find_static,  # noqa: PLC0415
        )

        css_path = find_static("pdf-icons.css")
        if not css_path:
            return ""
        try:
            with open(css_path, encoding="utf-8") as fh:
                return fh.read()
        except OSError:
            return ""

    def build_pdf_context(self):
        """Build nested step/section/question data used by the PDF review template."""
        questionnaire_document = self.questionnaire.document or {}
        application_document = self.document or {}
        questionnaire_steps = questionnaire_document.get("steps") or []
        application_steps = application_document.get("steps") or []

        # Resolve file upload answers once so repeated lookups stay deterministic.
        attachments_by_key = {
            str(attachment.key): attachment
            for attachment in self.attachments.filter(is_deleted=False)
        }

        steps = []
        for step_index, step in enumerate(questionnaire_steps):
            step_state = (
                application_steps[step_index]
                if step_index < len(application_steps)
                else {}
            )
            answers = step_state.get("answers") or {}
            step_payload = {
                "title": step.get("title") or f"Step {step_index + 1}",
                "sections": [],
            }

            for section_index, section in enumerate(step.get("sections") or []):
                section_questions = section.get("questions") or []
                dependent_question_parent_map = _build_dependent_question_parent_map(
                    section_questions,
                    step_index,
                    section_index,
                )
                answer_values_by_question_key = {
                    f"{step_index}.{section_index}-{question_index}": answers.get(
                        f"{section_index}-{question_index}"
                    )
                    for question_index, _question in enumerate(section_questions)
                }
                dependent_question_visibility_map = _build_dependent_question_visibility_map(
                    dependent_question_parent_map,
                    answer_values_by_question_key,
                )

                section_payload = {
                    "prefix": f"{chr(65 + section_index)})",
                    "title": section.get("title") or f"Section {section_index + 1}",
                    "description": section.get("description") or "",
                    "questions": [],
                }

                for question_index, question in enumerate(section_questions):
                    question_key = f"{step_index}.{section_index}-{question_index}"
                    if not dependent_question_visibility_map.get(question_key, True):
                        continue

                    answer_key = f"{section_index}-{question_index}"
                    answer_value = answers.get(answer_key)
                    section_payload["questions"].append(
                        _build_question_item(
                            question,
                            answer_value,
                            question_index,
                            attachments_by_key,
                        )
                    )

                step_payload["sections"].append(section_payload)

            steps.append(step_payload)

        return {
            "application": self,
            "steps": steps,
            # file:// URI so Prince reads the logo directly from disk rather than
            # making an outbound HTTP request that fails behind the auth proxy.
            "logo_src": f"file://{settings.STATIC_ROOT}/images/Government_of_Western_Australia_logo.png",
            # Inlined so Prince never needs to resolve an external stylesheet URL.
            "pdf_icon_css": self._load_pdf_icon_css(),
            # DRAFT watermark: only display for draft applications
            "is_draft": self.status == ApplicationStatus.DRAFT,
        }

    def render_pdf_html(self):
        """Render the standalone HTML template used as the Prince input document."""
        return render_to_string(
            "application-pdf-template.html",
            self.build_pdf_context(),
        )

    def generate_pdf(self, request=None):
        """Render the application HTML and convert it to a PDF using Prince XML."""
        prince_bin = getattr(settings, "PRINCE_BIN", "prince")
        html = self.render_pdf_html()

        # Write the HTML to a temporary file for debugging purposes (optional)
        # with open(
        #     f"/tmp/application_{self.id}.html", "w", encoding="utf-8"
        # ) as temp_html_file:
        #     temp_html_file.write(html)

        # Prefer the current request origin so Prince resolves root-relative static URLs
        # against the actual running Django host instead of a hardcoded dev address.
        base_url = request.build_absolute_uri("/") if request is not None else None

        # Prince returns raw PDF bytes when output is directed to stdout.
        pdf_bytes = Prince(prince_bin=prince_bin).from_string(
            html,
            # Base URL is required to resolve static assets like images and CSS.
            options={"--baseurl": base_url} if base_url else {},
        )
        pdf_buffer = io.BytesIO(pdf_bytes)
        pdf_buffer.seek(0)
        return pdf_buffer


# def certificate_path(instance, filename):
#     """Define the upload path for the certificate file."""
#     return f"certificates/{instance.application.id}/{filename}"


# class ApplicationCertificate(models.Model):
#     """Model to represent a certificate issued for an application."""

#     application = models.OneToOneField(
#         Application,
#         primary_key=True,
#         on_delete=models.CASCADE,
#         related_name="certificate",
#     )
#     certificate = models.FileField(upload_to=certificate_path, blank=False, null=False)
#     issued_at = models.DateTimeField(auto_now_add=True)

#     def __str__(self):
#         return f"Certificate for the application #{self.application.id} issued at {self.issued_at}"


def attachment_upload_path(instance, filename):
    """Define the upload path for the attachment file."""
    created_month = instance.application.created_at.strftime("%Y-%m")
    return f"attachments/{created_month}/{instance.application.key}/{instance.key}"


class ApplicationAttachment(models.Model):
    """Model to represent a file attached to an application."""

    id = models.BigAutoField(primary_key=True)
    key = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    application = models.ForeignKey(
        Application,
        on_delete=models.CASCADE,
        related_name="attachments",
        db_index=True,
        editable=False,
    )
    question = models.CharField(max_length=100, blank=False, null=False)
    name = models.CharField(max_length=255, blank=False, null=False)
    size = models.PositiveIntegerField(default=0, editable=False)
    file = models.FileField(
        upload_to=attachment_upload_path,
        blank=False,
        null=False,
    )
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True, editable=False)
    deleted_at = models.DateTimeField(blank=True, null=True, editable=False)

    class Meta:
        indexes = (
            models.Index(
                fields=["application", "is_deleted"],
                name="attachments_app_deleted_idx",
            ),
        )

    def __str__(self):
        return f"Attachment {self.key} for Application {self.application.id}"

    def soft_delete(self):
        """
        Mark the attachment as deleted and record when.
        """
        self.is_deleted = True
        self.deleted_at = timezone.now()
        self.save(update_fields=["is_deleted", "deleted_at"])

    def get_download_url(self, request):
        """Generate a download URL for this attachment."""
        return request.build_absolute_uri(f"/d/{self.application.key}/{self.key}")
