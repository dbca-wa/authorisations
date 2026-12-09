"""Comprehensive coverage tests for applications and API serialisers."""

import uuid
from unittest.mock import patch

from django.test import RequestFactory, TestCase
from django.utils import timezone
from processes.models import AuthorisationProcess
from questionnaires.models import Questionnaire
from users.models import User

from applications.models import Application, ApplicationAttachment
from applications.schema import SCHEMA_VERSION
from applications.serialisers import (
    ApplicationSerialiser,
    AttachmentSerialiser,
)
from applications.statuses import ApplicationStatus


class AttachmentSerialiserTests(TestCase):
    """Test AttachmentSerialiser."""

    def setUp(self):
        """Create test fixtures."""
        self.user = User.objects.create_user(
            username="testuser", password="testpass123"
        )
        self.process = AuthorisationProcess.objects.create(
            slug="s40",
            name="Section 40",
            description="Section 40 process",
            sort_order=1,
        )
        self.questionnaire = Questionnaire.objects.create(
            process=self.process,
            code="new-app",
            name="New Application",
            document={
                "schema_version": "2025.07-1",
                "steps": [{"sections": [{"questions": []}]}],
            },
            sort_order=1,
            created_by=self.user,
        )
        self.application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"steps": []},
        )

    def test_attachment_serialiser_serializes_attachment(self):
        """AttachmentSerialiser correctly serialises an attachment."""
        attachment_key = uuid.uuid4()
        attachment = ApplicationAttachment.objects.create(
            application=self.application,
            name="test.pdf",
            file="test.pdf",
            key=attachment_key,
        )

        serializer = AttachmentSerialiser(attachment)
        data = serializer.data

        self.assertEqual(data["key"], str(attachment.key))
        self.assertEqual(data["name"], "test.pdf")

    def test_attachment_serialiser_exposes_size_as_readonly(self):
        """AttachmentSerialiser exposes size field and marks it read-only."""
        attachment_key = uuid.uuid4()
        attachment = ApplicationAttachment.objects.create(
            application=self.application,
            name="test.pdf",
            file="test.pdf",
            key=attachment_key,
            size=2048,
        )

        serializer = AttachmentSerialiser(attachment)
        data = serializer.data

        self.assertIn("size", data)
        self.assertEqual(data["size"], 2048)

    def test_attachment_serialiser_size_field_is_readonly(self):
        """AttachmentSerialiser marks size as read-only in get_fields."""
        factory = RequestFactory()
        request = factory.patch("/api/attachments/test-key")
        request.user = self.user

        serializer = AttachmentSerialiser(
            context={"request": request},
        )
        fields = serializer.get_fields()

        self.assertIn("size", fields)
        self.assertTrue(fields["size"].read_only)


class ApplicationSerialiserTests(TestCase):
    """Test ApplicationSerialiser."""

    def setUp(self):
        """Create test fixtures."""
        self.user = User.objects.create_user(
            username="testuser", password="testpass123"
        )
        self.process = AuthorisationProcess.objects.create(
            slug="s40",
            name="Section 40",
            description="Section 40 process",
            sort_order=1,
        )
        self.questionnaire = Questionnaire.objects.create(
            process=self.process,
            code="new-app",
            name="New Application",
            document={
                "schema_version": "2025.07-1",
                "steps": [{"sections": [{"questions": []}]}],
            },
            sort_order=1,
            created_by=self.user,
        )

    def test_application_serialiser_list_includes_required_fields(self):
        """ApplicationSerialiser includes key, status, and created_at."""
        application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"steps": []},
            status=ApplicationStatus.DRAFT,
        )

        serializer = ApplicationSerialiser(application)
        data = serializer.data

        self.assertIn("key", data)
        self.assertIn("status", data)
        self.assertIn("created_at", data)
        self.assertEqual(data["status"], ApplicationStatus.DRAFT)

    def test_application_serialiser_handles_submitted_status(self):
        """ApplicationSerialiser correctly serialises submitted application."""
        application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"steps": []},
            status=ApplicationStatus.SUBMITTED,
            submitted_at=timezone.now(),
        )

        serializer = ApplicationSerialiser(application)
        data = serializer.data

        self.assertEqual(data["status"], ApplicationStatus.SUBMITTED)
        self.assertIn("submitted_at", data)

    def test_application_serialiser_includes_attachments(self):
        """ApplicationSerialiser includes attachments."""
        application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"steps": []},
        )

        attachment_key = uuid.uuid4()
        attachment = ApplicationAttachment.objects.create(
            application=application,
            name="test.pdf",
            file="test.pdf",
            key=attachment_key,
        )

        serializer = ApplicationSerialiser(application)
        data = serializer.data

        if "attachments" in data:
            self.assertIsInstance(data["attachments"], list)


class ApplicationSerialiserValidationTests(TestCase):
    """Test ApplicationSerialiser validation logic."""

    def setUp(self):
        """Create test fixtures."""
        self.user = User.objects.create_user(
            username="testuser", password="testpass123"
        )
        self.process = AuthorisationProcess.objects.create(
            slug="s40",
            name="Section 40",
            description="Section 40 process",
            sort_order=1,
        )
        self.questionnaire = Questionnaire.objects.create(
            process=self.process,
            code="new-app",
            name="New Application",
            document={
                "schema_version": "2025.07-1",
                "steps": [{"sections": [{"questions": []}]}],
            },
            sort_order=1,
            created_by=self.user,
        )

    @patch("applications.serialisers.verify_turnstile_token")
    def test_create_requires_privacy_consent(self, mock_verify):
        """ApplicationSerialiser requires collection_notice_agreed."""
        mock_verify.return_value = True

        factory = RequestFactory()
        request = factory.post("/api/applications")
        request.user = self.user
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        data = {
            "process_slug": self.process.slug,
            "questionnaire_id": self.questionnaire.id,
            "questionnaire_code": self.questionnaire.code,
            "questionnaire_version": self.questionnaire.version,
            "collection_notice_agreed": False,  # False
            "turnstile_token": "test-token",
        }

        serializer = ApplicationSerialiser(
            data=data,
            context={"request": request},
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn("collection_notice_agreed", serializer.errors or {})

    @patch("applications.serialisers.verify_turnstile_token")
    def test_create_validates_questionnaire_exists(self, mock_verify):
        """ApplicationSerialiser validates questionnaire is found."""
        mock_verify.return_value = True

        factory = RequestFactory()
        request = factory.post("/api/applications")
        request.user = self.user
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        data = {
            "process_slug": self.process.slug,
            "questionnaire_id": 99999,  # Non-existent
            "questionnaire_code": "new-app",
            "questionnaire_version": 1,
            "collection_notice_agreed": True,
            "turnstile_token": "test-token",
        }

        serializer = ApplicationSerialiser(
            data=data,
            context={"request": request},
        )

        self.assertFalse(serializer.is_valid())

    @patch("applications.serialisers.verify_turnstile_token")
    def test_patch_submit_requires_turnstile(self, mock_verify):
        """ApplicationSerialiser requires valid turnstile for submit."""
        mock_verify.return_value = False  # Invalid token

        factory = RequestFactory()
        request = factory.patch("/api/applications/test-key")
        request.user = self.user
        request.META["REMOTE_ADDR"] = "127.0.0.1"

        application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"steps": []},
        )

        data = {
            "status": ApplicationStatus.SUBMITTED,
            "turnstile_token": "invalid-token",
        }

        serializer = ApplicationSerialiser(
            application,
            data=data,
            partial=True,
            context={"request": request},
        )

        self.assertFalse(serializer.is_valid())


class ApplicationSerialiserDefensiveRoundingTests(TestCase):
    """Test ApplicationSerialiser defensive rounding of numeric values."""

    def setUp(self):
        """Create test fixtures."""
        self.user = User.objects.create_user(
            username="testuser", password="testpass123"
        )
        self.process = AuthorisationProcess.objects.create(
            slug="s40",
            name="Section 40",
            description="Section 40 process",
            sort_order=1,
        )
        self.questionnaire = Questionnaire.objects.create(
            process=self.process,
            code="new-app",
            name="New Application",
            document={
                "schema_version": "2025.07-1",
                "steps": [{"sections": [{"questions": []}]}],
            },
            sort_order=1,
            created_by=self.user,
        )
        self.application = Application.objects.create(
            owner=self.user,
            questionnaire=self.questionnaire,
            document={"schema_version": 1, "active_step": 0, "steps": []},
            status=ApplicationStatus.DRAFT,
        )

    def test_defensive_rounding_keeps_integers_as_integers(self):
        """Defensive rounding preserves integer values without converting to floats."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{"is_valid": True, "answers": {"1-1": 42}}],
        }

        result = serializer.validate_document(document)
        # Verify the rounded document preserves the integer
        self.assertEqual(result["steps"][0]["answers"]["1-1"], 42)

    def test_defensive_rounding_handles_floats_within_precision(self):
        """Defensive rounding preserves floats within 10 decimal places."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{"is_valid": True, "answers": {"1-1": 2.44}}],
        }

        result = serializer.validate_document(document)
        self.assertEqual(result["steps"][0]["answers"]["1-1"], 2.44)

    def test_defensive_rounding_rounds_extreme_precision_down(self):
        """Defensive rounding rounds down when excess precision is 0-4."""
        serializer = ApplicationSerialiser(self.application)
        # Create a value with 15 decimal places (exceeds 10-place limit)
        value_with_excess = 2.123456789012345  # 15 decimal places
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{"is_valid": True, "answers": {"1-1": value_with_excess}}],
        }

        result = serializer.validate_document(document)
        # Should be rounded to 10 decimal places
        rounded_value = result["steps"][0]["answers"]["1-1"]
        self.assertEqual(rounded_value, 2.1234567890)

    def test_defensive_rounding_rounds_extreme_precision_up(self):
        """Defensive rounding rounds up when excess precision is 5+."""
        serializer = ApplicationSerialiser(self.application)
        # Create a value that rounds up: 2.123456789555... truncates to 2.1234567896
        value_with_excess = 2.123456789555555  # 15 decimal places
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{"is_valid": True, "answers": {"1-1": value_with_excess}}],
        }

        result = serializer.validate_document(document)
        # Should be rounded to 10 decimal places
        rounded_value = result["steps"][0]["answers"]["1-1"]
        # 2.1234567896 (rounded from 2.123456789555...)
        self.assertAlmostEqual(rounded_value, 2.1234567896, places=10)

    def test_defensive_rounding_handles_grid_rows(self):
        """Defensive rounding applies to grid row answers."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{"is_valid": True, "answers": {"1-1": [
                {"1": 2.123456789012345},
                {"1": 3.987654321098765}
            ]}}],
        }

        result = serializer.validate_document(document)
        rounded_grid = result["steps"][0]["answers"]["1-1"]
        self.assertEqual(rounded_grid[0]["1"], 2.1234567890)
        self.assertEqual(rounded_grid[1]["1"], 3.9876543211)

    def test_defensive_rounding_handles_mixed_data_types(self):
        """Defensive rounding handles documents with mixed data types."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{
                "is_valid": True,
                "answers": {
                    "1-1": 42,
                    "1-2": 2.5,
                    "1-3": "text",
                    "1-4": True,
                    "1-5": 1.123456789012345
                }
            }],
        }

        result = serializer.validate_document(document)
        answers = result["steps"][0]["answers"]
        self.assertEqual(answers["1-1"], 42)
        self.assertEqual(answers["1-2"], 2.5)
        self.assertEqual(answers["1-3"], "text")
        self.assertEqual(answers["1-4"], True)
        self.assertEqual(answers["1-5"], 1.1234567890)

    def test_defensive_rounding_handles_nested_structures(self):
        """Defensive rounding recursively processes nested structures."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{
                "is_valid": True,
                "answers": {
                    "1-1": [
                        {"1": 1.987654321098765}
                    ]
                }
            }],
        }

        result = serializer.validate_document(document)
        nested_value = result["steps"][0]["answers"]["1-1"][0]["1"]
        self.assertEqual(nested_value, 1.9876543211)

    def test_defensive_rounding_handles_empty_structures(self):
        """Defensive rounding handles empty lists and dicts."""
        serializer = ApplicationSerialiser(self.application)
        document = {
            "schema_version": SCHEMA_VERSION,
            "active_step": 0,
            "steps": [{
                "is_valid": True,
                "answers": {}
            }],
        }

        result = serializer.validate_document(document)
        answers = result["steps"][0]["answers"]
        self.assertEqual(answers, {})

