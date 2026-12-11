"""End-to-end coverage for canonical numeric rounding at the form input boundary."""

import json

import pytest

from applications.models import Application
from processes.models import AuthorisationProcess
from questionnaires.models import Questionnaire
from questionnaires.schema import SCHEMA_VERSION


def _create_draft_application(
    authenticated_request_context_factory,
    applicant,
    *,
    slug: str,
    questions: list[dict],
) -> str:
    """Create a questionnaire and draft application for a numeric browser journey."""
    process = AuthorisationProcess.objects.create(
        slug=slug,
        name="Numeric rounding E2E",
        description="Numeric rounding E2E questionnaire",
        sort_order=10,
    )
    questionnaire = Questionnaire.objects.create(
        process=process,
        code=slug,
        name="Numeric rounding E2E",
        description="Numeric rounding E2E questionnaire",
        sort_order=1,
        created_by=applicant,
        updated_by=applicant,
        document={
            "schema_version": SCHEMA_VERSION,
            "steps": [
                {
                    "title": "Measurements",
                    "description": "",
                    "sections": [
                        {
                            "title": "Numeric values",
                            "description": "",
                            "questions": questions,
                        }
                    ],
                }
            ],
        },
    )

    auth_context = authenticated_request_context_factory(applicant)
    request_context = auth_context["context"]
    try:
        response = request_context.post(
            "/api/applications",
            data=json.dumps(
                {
                    "process_slug": process.slug,
                    "questionnaire_id": questionnaire.id,
                    "questionnaire_code": questionnaire.code,
                    "questionnaire_version": questionnaire.version,
                    "collection_notice_agreed": True,
                    "turnstile_token": "e2e-turnstile-token",
                }
            ),
            headers={
                str(auth_context["csrf_header"]): str(auth_context["csrf_token"]),
                "Content-Type": "application/json",
            },
        )
        assert response.status == 201
        return response.json()["key"]
    finally:
        request_context.dispose()


def _continue_to_review(page, application_key: str) -> None:
    """Save the current form answers and wait for the review page response."""
    with page.expect_response(
        lambda response: (
            response.request.method == "PUT"
            and response.url.endswith(f"/api/applications/{application_key}")
        )
    ) as save_response:
        page.get_by_role("button", name="Continue").click()

    assert save_response.value.status == 200
    page.get_by_role("button", name="Submit Application").wait_for(timeout=5000)


def _submit_from_review(page, application_key: str) -> None:
    """Complete Turnstile confirmation and submit the reviewed application."""
    page.wait_for_function(
        "() => document.querySelector('input[type=\"checkbox\"]')?.disabled === false",
        timeout=5000,
    )
    page.get_by_role("checkbox").click()

    with page.expect_response(
        lambda response: (
            response.request.method == "PATCH"
            and response.url.endswith(f"/api/applications/{application_key}")
        )
    ) as submit_response:
        page.get_by_role("button", name="Submit Application").click()

    assert submit_response.value.status == 200
    page.get_by_text("Application Successfully Submitted", exact=True).wait_for(
        timeout=5000
    )


@pytest.mark.e2e
@pytest.mark.django_db(transaction=True)
def test_root_number_rounding_reaches_storage_review_and_submission(
    authenticated_browser_context_factory,
    authenticated_request_context_factory,
    e2e_users,
    mock_turnstile_script,
):
    """Round a root number once on blur and preserve it through the complete workflow."""
    applicant = e2e_users["applicant"]
    application_key = _create_draft_application(
        authenticated_request_context_factory,
        applicant,
        slug="root-number-rounding",
        questions=[
            {
                "label": "Concentration",
                "type": "number",
                "is_required": True,
                "description": "Enter a concentration",
                "config": {"decimal_max_places": 3},
            }
        ],
    )

    context = authenticated_browser_context_factory(applicant)
    page = context.new_page()
    mock_turnstile_script(page)

    try:
        page.goto(f"/a/{application_key}")
        page.wait_for_load_state("networkidle", timeout=5000)

        concentration = page.get_by_label("Concentration")
        concentration.fill("42.11223344")
        concentration.blur()
        assert concentration.input_value() == "42.112"

        _continue_to_review(page, application_key)
        assert page.get_by_text("42.112", exact=True).is_visible()

        application = Application.objects.get(key=application_key)
        assert application.document["steps"][0]["answers"] == {"0-0": 42.112}

        _submit_from_review(page, application_key)
        application.refresh_from_db()
        assert application.status == "SUBMITTED"
        assert application.document["steps"][0]["answers"] == {"0-0": 42.112}
    finally:
        page.close()
        context.close()


@pytest.mark.e2e
@pytest.mark.django_db(transaction=True)
def test_grid_number_rounds_when_active_cell_blurs_or_enter_is_pressed(
    authenticated_browser_context_factory,
    authenticated_request_context_factory,
    e2e_users,
    mock_turnstile_script,
):
    """Replace the active cell value on blur and Enter."""
    applicant = e2e_users["applicant"]
    application_key = _create_draft_application(
        authenticated_request_context_factory,
        applicant,
        slug="grid-number-immediate-save",
        questions=[
            {
                "label": "Measurements",
                "type": "grid",
                "is_required": True,
                "description": "Enter one measurement",
                "config": {
                    "grid_columns": [
                        {
                            "label": "Concentration",
                            "type": "number",
                            "decimal_max_places": 3,
                        }
                    ]
                },
            }
        ],
    )

    context = authenticated_browser_context_factory(applicant)
    page = context.new_page()
    mock_turnstile_script(page)

    try:
        page.goto(f"/a/{application_key}")
        page.wait_for_load_state("networkidle", timeout=5000)
        page.get_by_role("button", name="Add Record").click()

        concentration = page.get_by_role("spinbutton")
        concentration.fill("42.123456789")
        concentration.blur()
        assert concentration.input_value() == "42.123"
        assert page.get_by_text("42.123456789", exact=True).count() == 0

        concentration.click()
        concentration.fill("42.123456789")
        concentration.press("Enter")
        assert page.get_by_text("42.123", exact=True).is_visible()

        _continue_to_review(page, application_key)
        application = Application.objects.get(key=application_key)
        assert application.document["steps"][0]["answers"] == {
            "0-0": [
                {"Concentration": 42.123},
            ]
        }
    finally:
        page.close()
        context.close()


@pytest.mark.e2e
@pytest.mark.django_db(transaction=True)
def test_grid_number_rounding_reaches_storage_review_and_submission(
    authenticated_browser_context_factory,
    authenticated_request_context_factory,
    e2e_users,
    mock_turnstile_script,
):
    """Round grid numbers on blur and preserve canonical rows through submission."""
    applicant = e2e_users["applicant"]
    application_key = _create_draft_application(
        authenticated_request_context_factory,
        applicant,
        slug="grid-number-rounding",
        questions=[
            {
                "label": "Measurements",
                "type": "grid",
                "is_required": True,
                "description": "Enter measurements",
                "config": {
                    "grid_columns": [
                        {
                            "label": "Concentration",
                            "type": "number",
                            "decimal_max_places": 3,
                        },
                        {
                            "label": "Dose rate",
                            "type": "number",
                            "decimal_max_places": 2,
                        },
                        {
                            "label": "Count",
                            "type": "number",
                            "decimal_max_places": 3,
                        },
                    ]
                },
            }
        ],
    )

    context = authenticated_browser_context_factory(applicant)
    page = context.new_page()
    mock_turnstile_script(page)

    try:
        page.goto(f"/a/{application_key}")
        page.wait_for_load_state("networkidle", timeout=5000)
        page.get_by_role("button", name="Add Record").click()

        number_inputs = page.get_by_role("spinbutton")
        assert number_inputs.count() == 3
        number_inputs.nth(0).fill("42.11223344")
        number_inputs.nth(1).fill("7.456789")
        number_inputs.nth(2).fill("42")
        page.get_by_label("Save").click()

        assert page.get_by_text("42.112", exact=True).is_visible()
        assert page.get_by_text("7.46", exact=True).is_visible()
        assert page.get_by_text("42", exact=True).is_visible()

        _continue_to_review(page, application_key)
        assert page.get_by_text("42.112", exact=True).is_visible()
        assert page.get_by_text("7.46", exact=True).is_visible()
        assert page.get_by_text("42", exact=True).is_visible()

        expected_row = {
            "Concentration": 42.112,
            "Dose rate": 7.46,
            "Count": 42,
        }
        application = Application.objects.get(key=application_key)
        assert application.document["steps"][0]["answers"] == {"0-0": [expected_row]}

        _submit_from_review(page, application_key)
        application.refresh_from_db()
        assert application.status == "SUBMITTED"
        assert application.document["steps"][0]["answers"] == {"0-0": [expected_row]}
    finally:
        page.close()
        context.close()
