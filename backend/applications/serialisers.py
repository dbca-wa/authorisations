import re
from mimetypes import guess_file_type
from os import path

import requests
from api.serialisers import JsonSchemaSerialiserMixin
from django.conf import settings
from django.db import IntegrityError, transaction
from django.template.defaultfilters import filesizeformat
from pyfsig import find_matches_for_file_header
from questionnaires.models import Questionnaire
from rest_framework import exceptions, serializers, status

from .models import (
    Application,
    ApplicationAttachment,
)
from .schema import SCHEMA_VERSION, get_answers_schema
from .statuses import (
    REVIEW_QUEUE_STATUSES,
    ApplicationStatus,
)


def verify_turnstile_token(
    token: str,
    remote_ip: str | None = None,
    idempotency_key: str | None = None,
) -> bool:
    """Verify a Turnstile token against Cloudflare Siteverify.

    The application create flow should fail closed: if the service is not
    configured, the token is missing, or the verification request fails, the
    token is treated as invalid and application creation is rejected.
    """
    secret_key = settings.TURNSTILE_SECRET_KEY

    if not secret_key or not token:
        return False

    payload = {
        "secret": secret_key,
        "response": token,
    }

    # Include the client IP when available so Siteverify can evaluate the
    # token in the same request context that produced it.
    if remote_ip:
        payload["remoteip"] = remote_ip

    # Reuse the same idempotency key for retry-safe validations of the same
    # submission attempt.
    if idempotency_key:
        payload["idempotency_key"] = idempotency_key

    try:
        response = requests.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data=payload,
            timeout=5,
        )
        response.raise_for_status()
        response_data = response.json()
    except (requests.RequestException, ValueError):
        return False

    return bool(response_data.get("success"))


class ApplicationSerialiser(JsonSchemaSerialiserMixin, serializers.ModelSerializer):
    """
    Serializer for the Application model.
    """

    owner_email = serializers.CharField(
        source="owner.username",
        required=False,
        read_only=True,
    )
    owner_fullname = serializers.SerializerMethodField(
        required=False,
        read_only=True,
        method_name="get_owner_fullname",
    )
    process_slug = serializers.SlugField(
        source="questionnaire.process.slug",
        required=False,
        read_only=True,
    )
    process_sort_order = serializers.IntegerField(
        source="questionnaire.process.sort_order",
        required=False,
        read_only=True,
    )
    questionnaire_id = serializers.IntegerField(
        source="questionnaire.id",
        required=False,
        read_only=True,
    )
    questionnaire_code = serializers.CharField(
        source="questionnaire.code",
        required=False,
        read_only=True,
    )
    questionnaire_name = serializers.CharField(
        source="questionnaire.name",
        required=False,
        read_only=True,
    )
    questionnaire_version = serializers.IntegerField(
        source="questionnaire.version",
        required=False,
        read_only=True,
    )
    questionnaire_sort_order = serializers.IntegerField(
        source="questionnaire.sort_order",
        required=False,
        read_only=True,
    )
    collection_notice_agreed = serializers.BooleanField(
        required=False,
        write_only=True,
    )
    turnstile_token = serializers.CharField(
        required=False,
        write_only=True,
        trim_whitespace=True,
    )
    internal_id = serializers.CharField(
        required=False,
        read_only=True,
    )
    document = serializers.JSONField(
        required=False,
        read_only=True,
    )

    class Meta:
        model = Application
        fields = (
            "id",
            "key",
            "internal_id",
            "owner_email",
            "owner_fullname",
            "process_slug",
            "process_sort_order",
            "questionnaire_id",
            "questionnaire_code",
            "questionnaire_name",
            "questionnaire_version",
            "questionnaire_sort_order",
            "collection_notice_agreed",
            "turnstile_token",
            "status",
            "created_at",
            "updated_at",
            "submitted_at",
            "document",
        )
        # All fields are read-only by default (see `.get_fields()` method).
        read_only_fields = fields

    def get_owner_fullname(self, obj: Application) -> str:
        """Return the owner's full name (first_name + last_name)."""
        owner = getattr(obj, "owner", None)
        if owner is None:
            return ""
        first_name = getattr(owner, "first_name", "").strip()
        last_name = getattr(owner, "last_name", "").strip()
        fullname = f"{first_name} {last_name}".strip()
        return fullname or getattr(owner, "username", "")

    def get_fields(self, *args, **kwargs):
        fields = super().get_fields(*args, **kwargs)
        request = self.context.get("request", None)

        # Default to False when request is not present (e.g., during schema generation)
        isPost = request.method == "POST" if request else False
        isPut = request.method == "PUT" if request else False
        isPatch = request.method == "PATCH" if request else False

        # CREATE / POST
        # Questionnaire ID is required when creating
        fields["questionnaire_id"].required = isPost
        fields["questionnaire_id"].read_only = not isPost
        # Process slug is required when creating (to confirm data integrity)
        fields["process_slug"].required = isPost
        fields["process_slug"].read_only = not isPost
        # Questionnaire code is required when creating (to confirm data integrity)
        fields["questionnaire_code"].required = isPost
        fields["questionnaire_code"].read_only = not isPost
        # Questionnaire version is required when creating (to confirm data integrity)
        fields["questionnaire_version"].required = isPost
        fields["questionnaire_version"].read_only = not isPost
        # Collection notice acknowledgement is required when creating for auditability.
        fields["collection_notice_agreed"].required = isPost
        fields["collection_notice_agreed"].read_only = not isPost
        # Turnstile verification token is required during create and final submit PATCH.
        fields["turnstile_token"].required = isPost or isPatch
        fields["turnstile_token"].read_only = not (isPost or isPatch)

        # Document field is required only when updating
        fields["document"].required = isPut
        fields["document"].read_only = not isPut

        # Status field is required only when updating via PATCH
        fields["status"].required = isPatch
        fields["status"].read_only = not isPatch

        return fields

    def to_representation(self, instance):
        """Exclude ``document`` from list responses to reduce payload size.

        The ``document`` field is only meaningful on single-record detail views
        (FormLayout). Including it in list responses wastes bandwidth since no
        list-consuming component reads it.
        """
        data = super().to_representation(instance)
        # The viewset sets ``action`` on the serialiser context's view; retrieve
        # is the only action that should include the full document payload.
        view = self.context.get("view")
        is_detail = view and getattr(view, "action", None) == "retrieve"
        if not is_detail:
            data.pop("document", None)
        return data

    def validate_status(self, value):
        """
        Validate applicant-initiated status transitions per STATUS-WORKFLOW.md.

        Enforces the workflow state machine for applicants:
        - DRAFT → SUBMITTED: Submit application for review (with Turnstile verification)
        - DRAFT → DISCARDED: Applicant abandons the draft application
        - DISCARDED → DRAFT: Applicant reverts the discard decision
        - Any pre-decision state → WITHDRAWN: Applicant withdraws the application

        The pre-decision states (allowing withdrawal) are: DRAFT, SUBMITTED,
        UNDER_REVIEW, UNDER_ASSESSMENT. These can transition to WITHDRAWN at any
        time before a final decision (APPROVED, REJECTED, etc.) is made.

        Args:
            value: The requested target status

        Returns:
            str: The validated status value if transition is permitted

        Raises:
            ValidationError: If the transition is not allowed from current status
        """
        # Draft -> Submitted
        if (
            self.instance.status == ApplicationStatus.DRAFT
            and value == ApplicationStatus.SUBMITTED
        ):
            return value

        # Draft -> Discarded (applicant abandons draft)
        if (
            self.instance.status == ApplicationStatus.DRAFT
            and value == ApplicationStatus.DISCARDED
        ):
            return value

        # Discarded -> Draft (applicant reverts the discard decision)
        if (
            self.instance.status == ApplicationStatus.DISCARDED
            and value == ApplicationStatus.DRAFT
        ):
            return value

        # Owner can withdraw from any pre-decision state
        if value == ApplicationStatus.WITHDRAWN and self.instance.status in [
            ApplicationStatus.SUBMITTED,
            ApplicationStatus.UNDER_REVIEW,
            ApplicationStatus.UNDER_ASSESSMENT,
        ]:
            return value

        raise exceptions.ValidationError(
            f"Invalid status transition from {self.instance.status} to {value}"
        )

    def validate_turnstile_token(self, value: str) -> str:
        """Validate Turnstile token for create and final submit flows.

        For POST create requests, Turnstile is always required.
        For PATCH requests, Turnstile is required only for the draft->submitted
        transition, using application key as idempotency key.
        """
        request = self.context.get("request")
        if request is None:
            return value

        request_meta = getattr(request, "META", {})
        remote_ip = request_meta.get("REMOTE_ADDR")

        if request.method == "POST":
            if not verify_turnstile_token(value, remote_ip):
                raise exceptions.ValidationError(
                    "Turnstile verification failed. Please try again."
                )
            return value

        if request.method == "PATCH":
            requested_status = self.initial_data.get("status")
            if (
                self.instance is not None
                and self.instance.status == ApplicationStatus.DRAFT
                and requested_status == ApplicationStatus.SUBMITTED
            ):
                idempotency_key = str(self.instance.key)
                if not verify_turnstile_token(value, remote_ip, idempotency_key):
                    raise exceptions.ValidationError(
                        "Turnstile verification failed. Please try again."
                    )

        return value

    def _apply_defensive_rounding(self, obj, max_decimal_places=10):
        """Recursively round numeric values to prevent extreme precision.

        This is a defensive measure to ensure numeric values don't exceed
        a reasonable precision ceiling (default 10 decimal places).
        Rounding is applied to both root answers and grid row answers.

        Args:
            obj: Document or nested structure to process
            max_decimal_places: Maximum allowed decimal places (default 10)

        Returns:
            The same object structure with numeric values rounded
        """
        if isinstance(obj, dict):
            return {k: self._apply_defensive_rounding(v, max_decimal_places) for k, v in obj.items()}
        elif isinstance(obj, list):
            return [self._apply_defensive_rounding(item, max_decimal_places) for item in obj]
        elif isinstance(obj, float):
            # Round to max_decimal_places
            factor = 10 ** max_decimal_places
            return round(obj * factor) / factor
        else:
            return obj

    def validate_document(self, value):
        """Validate document schema version and structure.

        Enforces that the document has schema_version matching the current
        application schema version (SCHEMA_VERSION from applications.schema).
        Applies defensive rounding to numeric values to prevent extreme precision.
        """
        # Check status first (original behavior - prevents modification of non-DRAFT applications)
        if self.instance.status != ApplicationStatus.DRAFT:
            raise exceptions.ValidationError(
                f"Cannot modify document with status '{self.instance.status}'"
            )

        # Then check schema version
        doc_version = value.get("schema_version") if isinstance(value, dict) else None
        if doc_version != SCHEMA_VERSION:
            raise exceptions.ValidationError(
                f"Schema version mismatch: expected {SCHEMA_VERSION}, got {doc_version}. "
            )

        # Apply defensive rounding to numeric values
        value = self._apply_defensive_rounding(value, max_decimal_places=10)

        # Validate and return with the JSON schema
        schema = get_answers_schema()
        return self._validate_document(value, schema)

    def validate(self, attrs):
        """
        Object-level validation to ensure the questionnaire exists and matches the
        provided process slug, code, and version.
        """
        # Only creation needs questionnaire identity checks.
        request = self.context.get("request")
        if request.method != "POST":
            return attrs

        questionnaire_data = attrs.get("questionnaire") or {}
        process_data = questionnaire_data.get("process") or {}

        process_slug = process_data.get("slug")
        questionnaire_id = questionnaire_data.get("id")
        questionnaire_code = questionnaire_data.get("code")
        questionnaire_version = questionnaire_data.get("version")
        collection_notice_agreed = attrs.get("collection_notice_agreed")

        # Ensure all integrity fields are present.
        if (
            not process_slug
            or not questionnaire_id
            or not questionnaire_code
            or not questionnaire_version
        ):
            raise exceptions.ValidationError(
                "Process slug, questionnaire id, code and version are required."
            )

        # Creation is allowed only when explicit collection notice consent is acknowledged.
        if collection_notice_agreed is not True:
            raise exceptions.ValidationError(
                {
                    "collection_notice_agreed": "This field must be true to create an application."
                }
            )

        # Reuse a previously validated questionnaire instance when possible.
        questionnaire: Questionnaire = self.context.get("questionnaire", None)
        if (
            isinstance(questionnaire, Questionnaire)
            and questionnaire.process.slug == process_slug
            and questionnaire.id == questionnaire_id
            and questionnaire.code == questionnaire_code
            and questionnaire.version == questionnaire_version
        ):
            return attrs

        # Otherwise, fetch the questionnaire by the provided identity fields.
        try:
            questionnaire = Questionnaire.objects.select_related("process").get(
                process__slug=process_slug,
                id=questionnaire_id,
                code=questionnaire_code,
                version=questionnaire_version,
            )
        except Questionnaire.DoesNotExist:
            raise exceptions.ValidationError(
                "Questionnaire with the provided process slug, id, code and version does not exist."
            )

        # Add the found questionnaire to the context for later use.
        self.context["questionnaire"] = questionnaire

        return attrs

    def create(self, validated_data):
        """
        Create a new Application instance.
        """
        # Make sure we have the questionnaire object
        try:
            questionnaire = self.context["questionnaire"]
        except KeyError:
            raise exceptions.ValidationError(
                "Questionnaire not found in context, validation did not run."
            )

        # Hardcode the version from the current schema
        schema = get_answers_schema()

        # Create a fresh document with questionnaire schema version
        document = {
            "schema_version": schema["properties"]["schema_version"]["default"],
            # initially with single step
            "active_step": 0,
            "steps": [{"is_valid": None, "answers": {}}],
        }

        # Validate and return with the JSON schema
        self._validate_document(document, schema)

        create_data = {
            "owner": self.context["request"].user,
            "questionnaire": questionnaire,
            "document": document,
        }

        return super().create(create_data)


class FileTooLargeError(exceptions.APIException):
    """
    Custom exception for payloads that are too large.
    """

    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    default_detail = "The file is too large."
    default_code = "file_too_large"


# Compile the question index pattern (zero-indexed); examples:
# 0.1-1 : step 0, section 1, question 1
# 2.3-4 : step 2, section 3, question 4
QUESTION_IDX_PATTERN = re.compile(r"^\d+\.\d+\-\d+$")


class AttachmentSerialiser(serializers.ModelSerializer):
    """
    Serializer for ApplicationAttachment model.
    """

    application_key = serializers.UUIDField(
        source="application.key",
        required=False,
        read_only=True,
    )

    download_url = serializers.SerializerMethodField(
        required=False,
        read_only=True,
        method_name="get_download_url",
    )

    class Meta:
        model = ApplicationAttachment
        fields = (
            "key",
            "application_key",
            "question",
            "name",
            "size",
            "file",
            "created_at",
            "download_url",
        )
        read_only_fields = (
            "key",
            "application_key",
            "question",
            "size",
            "created_at",
            "download_url",
        )
        # `file` field is write-only and required only when creating a new attachment.
        extra_kwargs = {
            "file": {"write_only": True},
        }

    def get_download_url(self, obj: ApplicationAttachment) -> str | None:
        request = self.context.get("request")
        if request is None:
            return None

        return obj.get_download_url(request)

    def get_fields(self, *args, **kwargs):
        fields = super().get_fields(*args, **kwargs)
        request = self.context.get("request", None)

        # Default to False when request is not present (e.g., during schema generation)
        isPost = request.method == "POST" if request else False
        isPatch = request.method == "PATCH" if request else False

        # `application` field is required only when first creating
        fields["application_key"].required = isPost
        fields["application_key"].read_only = not isPost

        # `question` field is required only when first creating
        fields["question"].required = isPost
        fields["question"].read_only = not isPost

        # `file` field is writable / required only when first creating the instance
        fields["file"].required = isPost
        fields["file"].read_only = not isPost

        # `name` field is writable only on first create or PATCH updates, but not on PUT updates
        fields["name"].required = isPost or isPatch
        fields["name"].read_only = not (isPost or isPatch)

        return fields

    def validate_file(self, value: serializers.FileField) -> serializers.FileField:
        """
        Validate the uploaded file for size and type, using both the file header and extension.
        """
        # Validate the file size first
        if value.size > settings.UPLOAD_MAX_SIZE:
            raise FileTooLargeError(
                f"File size exceeds the limit of {filesizeformat(settings.UPLOAD_MAX_SIZE)}. "
                f"Current size: {filesizeformat(value.size)}",
            )

        # Get the file extension
        _, extension = path.splitext(value.name)
        extension = extension.lstrip(".").lower()

        # Get the possible mime types based on the "magic bytes"
        matches = find_matches_for_file_header(file_header=value.read(32))

        # Reset the file pointer to the beginning after reading the header
        value.seek(0)

        for match in matches:
            match_mimetype, _ = guess_file_type(f"file.{match.file_extension}")
            # File extension must match and mime type must be allowed
            if (
                match.file_extension == extension
                and match_mimetype in settings.UPLOAD_MIME_TYPES
            ):
                return value

        # Decline by default
        raise exceptions.ValidationError(
            "File type cannot be determined or is not allowed."
        )

    def validate_application_key(self, value):
        """
        Validate the application key to ensure it exists and belongs to the user.
        Also, cache the application instance in the context for later use in create().
        """
        request = self.context.get("request")
        try:
            application = Application.objects.select_related(
                "questionnaire", "questionnaire__process"
            ).get(key=value, owner=request.user)
        except Application.DoesNotExist:
            raise serializers.ValidationError("Application not found.")

        # Cache for later to avoid re-query in create()
        self.context["application"] = application
        return value

    def validate_name(self, value):
        """
        Validate and normalise the attachment name by trimming whitespace.
        Ensure the name is not empty after trimming.
        """
        name = value.strip() if value else ""
        if not name:
            raise serializers.ValidationError(
                "Name cannot be empty or contain only whitespace."
            )
        return name

    def validate_question(self, value):
        """
        Validate the question index format (does not parse definition here).
        Definition parsing is deferred to object-level validate() for guaranteed ordering.
        """
        question_idx = value.strip()
        if not question_idx:
            raise serializers.ValidationError("Question index cannot be empty.")

        # Regex validates format: ensures all digits and correct structure
        if not re.match(QUESTION_IDX_PATTERN, question_idx):
            raise serializers.ValidationError(
                "Question index must follow format: step.section-question (e.g., 0.1-2)"
            )

        return question_idx

    def validate(self, data):
        """
        Object-level validation: Parse question definition and validate against file_max_attachments.
        This runs after all field validators, guaranteeing access to cached application.

        On PATCH (rename), only `name` is being mutated — application/question context
        is not sent and not needed, so skip POST-specific validation entirely.
        """
        request = self.context.get("request")
        is_post = request.method == "POST" if request else False

        # PATCH updates (rename) only touch `name`; skip creation-only validation.
        if not is_post:
            return data

        # Get the cached application from field validator
        application = self.context.get("application")
        if application is None:
            raise serializers.ValidationError(
                "Application not found in context. Ensure application_key validation ran first."
            )

        # Parse question index: "step.section-question" format
        # Regex already validated format in validate_question(), so this won't fail
        question_idx = data.get("question", "")
        parts = question_idx.split("-")
        step_section, question_num = parts[0].split("."), int(parts[1])
        step_idx, section_idx = int(step_section[0]), int(step_section[1])

        # Look up the question in questionnaire document
        try:
            question_def = application.questionnaire.document["steps"][step_idx][
                "sections"
            ][section_idx]["questions"][question_num]
        except (KeyError, IndexError, TypeError):
            raise serializers.ValidationError(
                {"question": "Question not found in questionnaire definition."}
            )

        # Cache the question definition for use in create()
        self.context["question_def"] = question_def

        return data

    def create(self, validated_data):
        # Pull cached instances
        application = self.context.pop("application", None)
        question_def = self.context.pop("question_def", None)

        # Explicitly raise errors if we don't have the required cached values
        if application is None:
            raise exceptions.ValidationError(
                {
                    "application_key": "Application not found in context, validation did not run."
                }
            )

        if question_def is None:
            raise exceptions.ValidationError(
                {
                    "question": "Question definition not found in context, validation did not run."
                }
            )

        # Prepare the attachment instance data
        try:
            data = {
                "application": application,
                "question": validated_data["question"],
                "name": validated_data["name"],
                "size": validated_data["file"].size,
                "file": validated_data["file"],
            }
        except KeyError as e:
            raise serializers.ValidationError("Missing required field: " + str(e))

        # Validate file_max_attachments limit and create in atomic transaction
        # Use select_for_update() to serialize concurrent requests for the same application
        # and prevent race conditions where multiple requests bypass the attachment limit check
        question_idx = validated_data["question"]
        max_attachments = min(question_def.get("config", {}).get("file_max_attachments") or 1, 20)

        with transaction.atomic():
            # Lock the application row to prevent concurrent attachment creation
            Application.objects.select_for_update().get(pk=application.pk)

            # Count existing non-deleted attachments within the transaction
            # This ensures we're counting after acquiring the lock
            existing_count = ApplicationAttachment.objects.filter(
                application=application,
                question=question_idx,
                is_deleted=False,
            ).count()

            # Validate the limit under the lock
            if existing_count >= max_attachments:
                raise serializers.ValidationError(
                    {
                        "file": f"Maximum {max_attachments} attachment(s) allowed for this question, current: {existing_count}"
                    }
                )

            # Create the attachment record (still within atomic + locked transaction)
            try:
                attachment = ApplicationAttachment.objects.create(**data)
            except IntegrityError as e:
                raise serializers.ValidationError(
                    "An attachment for this question already exists. " + str(e)
                )

        return attachment

    def update(self, instance, validated_data):
        # Disallow changing the file via update endpoints
        if "file" in validated_data:
            raise serializers.ValidationError({"file": "File cannot be updated."})

        # Only allow renaming
        try:
            name = validated_data["name"]
        except KeyError:
            raise serializers.ValidationError({"name": "Name is required for update."})

        # Do update the name and save
        instance.name = name
        instance.save(update_fields=["name"])
        return instance


class ReviewerSerialiser(serializers.ModelSerializer):
    """
    Serialiser for the reviewer-facing application view.

    All fields are read-only except ``status``, which a reviewer may advance
    via PATCH. Transition validation enforces that:
      - the current status is a review-queue status (i.e. the application is
        actually awaiting reviewer action), and
      - the requested status is one a reviewer is permitted to set.
    """

    owner_email = serializers.CharField(
        source="owner.username",
        read_only=True,
    )
    owner_fullname = serializers.SerializerMethodField(
        required=False,
        read_only=True,
        method_name="get_owner_fullname",
    )
    process_slug = serializers.SlugField(
        source="questionnaire.process.slug",
        read_only=True,
    )
    process_sort_order = serializers.IntegerField(
        source="questionnaire.process.sort_order",
        read_only=True,
    )
    questionnaire_id = serializers.IntegerField(
        source="questionnaire.id",
        read_only=True,
    )
    questionnaire_name = serializers.CharField(
        source="questionnaire.name",
        read_only=True,
    )
    questionnaire_version = serializers.IntegerField(
        source="questionnaire.version",
        read_only=True,
    )
    questionnaire_sort_order = serializers.IntegerField(
        source="questionnaire.sort_order",
        read_only=True,
    )
    internal_id = serializers.CharField(read_only=True)

    class Meta:
        model = Application
        fields = (
            "id",
            "key",
            "internal_id",
            "owner_email",
            "owner_fullname",
            "process_slug",
            "process_sort_order",
            "questionnaire_id",
            "questionnaire_name",
            "questionnaire_version",
            "questionnaire_sort_order",
            "status",
            "created_at",
            "updated_at",
            "submitted_at",
        )
        # All fields are read-only by default; status is made writable via PATCH in get_fields().
        read_only_fields = fields

    def get_owner_fullname(self, obj: Application) -> str:
        """Return the owner's full name (first_name + last_name)."""
        owner = getattr(obj, "owner", None)
        if owner is None:
            return ""
        first_name = getattr(owner, "first_name", "").strip()
        last_name = getattr(owner, "last_name", "").strip()
        fullname = f"{first_name} {last_name}".strip()
        return fullname or getattr(owner, "username", "")

    def get_fields(self, *args, **kwargs):
        fields = super().get_fields(*args, **kwargs)
        request = self.context.get("request", None)

        isPatch = request.method == "PATCH" if request else False

        # Status is the only writable field, and only during a PATCH status-advancement request.
        fields["status"].required = isPatch
        fields["status"].read_only = not isPatch

        return fields

    def validate_status(self, value: str) -> str:
        """
        Validate reviewer-initiated status transitions per STATUS-WORKFLOW.md.

        Enforces strict state machine transitions for reviewers:

        SUBMITTED state:
        - → UNDER_REVIEW: Reviewer claims the application for administrative review

        UNDER_REVIEW state:
        - → DRAFT: Return to applicant for additional information
        - → UNDER_ASSESSMENT: Escalate to next stage for technical assessment

        UNDER_ASSESSMENT state:
        - → DRAFT: Return to applicant for re-submission
        - → APPROVED: Final decision: approved
        - → APPROVED_WITH_CONDITIONS: Final decision: approved with conditions
        - → REJECTED: Final decision: rejected
        - → DEFERRED: Final decision: deferred for later review

        This validation ensures:
        1. Applications only progress through designated review queue states
        2. Invalid state progressions are rejected at the validation layer
        3. Staff cannot set applicant-only statuses (DISCARDED, WITHDRAWN)
        4. The workflow respects the role boundaries in STATUS-WORKFLOW.md

        Args:
            value: The requested target status (must be ApplicationStatus enum value)

        Returns:
            str: The validated status value if transition is permitted

        Raises:
            ValidationError: If the application is not in the review queue, or the
                           transition is not permitted from the current status
        """
        current = self.instance.status

        # Guard: the application must actually be in the review queue.
        if current not in REVIEW_QUEUE_STATUSES:
            raise exceptions.ValidationError(
                f"Application with status '{current}' is not in the review queue."
            )

        # Define permitted transitions per current status (using STATUS-WORKFLOW.md)
        permitted_transitions = {
            ApplicationStatus.SUBMITTED: [
                ApplicationStatus.UNDER_REVIEW,  # Reviewer claims for administrative review
            ],
            ApplicationStatus.UNDER_REVIEW: [
                ApplicationStatus.DRAFT,  # Return to applicant for more information
                ApplicationStatus.UNDER_ASSESSMENT,  # Move to technical assessment
            ],
            ApplicationStatus.UNDER_ASSESSMENT: [
                ApplicationStatus.DRAFT,  # Return to applicant for re-submission
                ApplicationStatus.APPROVED,  # Final decision: approved
                ApplicationStatus.APPROVED_WITH_CONDITIONS,  # Final decision: approved with conditions
                ApplicationStatus.REJECTED,  # Final decision: rejected
                ApplicationStatus.DEFERRED,  # Final decision: deferred
            ],
        }

        allowed = permitted_transitions.get(current, [])
        if value not in allowed:
            raise exceptions.ValidationError(
                f"Cannot transition from {current} to {value}. "
                f"Permitted transitions from {current}: {', '.join(allowed) or 'none'}."
            )

        return value
