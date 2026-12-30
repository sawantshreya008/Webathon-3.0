import sqlite3
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app import auth
from app.main import app
from app.routes import api as api_routes
from app.services.data import load_data


class AuthenticationFlowTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        auth.DATABASE_PATH = Path(self.temp_dir.name) / "auth.sqlite3"
        auth.initialize_auth_database()
        api_routes._demo_listings = []
        api_routes._demo_locations = []
        api_routes._enquiries = []
        api_routes._material_requests = []
        api_routes._assessments = {}
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.temp_dir.cleanup()

    def signup(self, email, role, password="strong-password-123"):
        return self.client.post(
            "/api/auth/signup",
            json={
                "full_name": "Test Account",
                "email": email,
                "phone_number": "+91 9876543210",
                "password": password,
                "role": role,
                "terms_accepted": True,
            },
        )

    def test_signup_cookie_me_and_logout(self):
        response = self.signup("buyer@example.com", "buyer")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["user"]["id"])
        self.assertNotIn("password", response.json()["user"])
        cookie = response.headers["set-cookie"].lower()
        self.assertIn("httponly", cookie)
        self.assertIn("max-age=2592000", cookie)
        with sqlite3.connect(auth.DATABASE_PATH) as connection:
            password_hash = connection.execute("SELECT password_hash FROM users").fetchone()[0]
        self.assertTrue(password_hash.startswith("$argon2id$"))
        self.assertNotEqual(password_hash, "strong-password-123")

        self.assertEqual(self.client.get("/api/auth/me").json()["user"]["role"], "buyer")
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_duplicate_email_and_role_mismatch_are_reported(self):
        self.assertEqual(self.signup("seller@example.com", "seller").status_code, 200)
        duplicate = self.signup("  SELLER@Example.com  ", "buyer")
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(
            duplicate.json()["detail"],
            "You have already signed up with this email. Please log in.",
        )
        same_name_different_email = self.signup("another@example.com", "buyer")
        self.assertEqual(same_name_different_email.status_code, 200)

        self.client.post("/api/auth/logout")
        wrong_role = self.client.post(
            "/api/auth/login",
            json={
                "email": "seller@example.com",
                "password": "strong-password-123",
                "role": "buyer",
                "remember_me": False,
            },
        )
        self.assertEqual(wrong_role.status_code, 403)
        self.assertEqual(
            wrong_role.json()["detail"],
            "This account is registered as a Seller. Please choose Seller to log in.",
        )
        wrong_password = self.client.post(
            "/api/auth/login",
            json={
                "email": "seller@example.com",
                "password": "wrong-password-123",
                "role": "seller",
                "remember_me": False,
            },
        )
        self.assertEqual(wrong_password.status_code, 401)
        login = self.client.post(
            "/api/auth/login",
            json={
                "email": "seller@example.com",
                "password": "strong-password-123",
                "role": "seller",
                "remember_me": False,
            },
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("max-age=28800", login.headers["set-cookie"].lower())

    def test_profile_updates_persist_without_exposing_password(self):
        self.signup("profile@example.com", "buyer")
        response = self.client.put(
            "/api/auth/me",
            json={"full_name": "Updated Name", "phone_number": "+91 9123456780"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["full_name"], "Updated Name")
        self.assertEqual(self.client.get("/api/auth/me").json()["user"]["phone_number"], "+91 9123456780")
        self.assertNotIn("password_hash", response.json()["user"])

    def test_marketplace_requires_role_and_listing_owner_for_changes(self):
        self.assertEqual(self.client.get("/api/listings").status_code, 200)
        unauthorized = self.client.post(
            "/api/listings",
            json={
                "material_id": "brick",
                "material": "Reclaimed bricks",
                "quantity": 50,
                "unit": "pieces",
                "condition": "Good / Reusable",
                "location": "Pune, Maharashtra",
                "price": 5,
                "price_unit": "piece",
            },
        )
        self.assertEqual(unauthorized.status_code, 401)

        self.signup("owner@example.com", "seller")
        listing = self.client.post(
            "/api/listings",
            json={
                "material_id": "brick",
                "material": "Reclaimed bricks",
                "quantity": 50,
                "unit": "pieces",
                "condition": "Good / Reusable",
                "location": "Pune, Maharashtra",
                "price": 5,
                "price_unit": "piece",
            },
        ).json()
        self.client.post("/api/auth/logout")
        self.signup("other@example.com", "seller")
        self.assertEqual(self.client.delete(f"/api/listings/{listing['id']}").status_code, 404)
        self.client.post("/api/auth/logout")
        self.client.post(
            "/api/auth/login",
            json={
                "email": "owner@example.com",
                "password": "strong-password-123",
                "role": "seller",
                "remember_me": False,
            },
        )
        self.assertEqual(self.client.delete(f"/api/listings/{listing['id']}").status_code, 200)

    def test_buyer_enquiry_reaches_listing_seller_and_reply_returns(self):
        self.signup("seller@example.com", "seller")
        listing = self.client.post(
            "/api/listings",
            json={
                "material_id": "wood",
                "material": "Reusable timber",
                "quantity": 12,
                "unit": "pieces",
                "condition": "Good / Reusable",
                "location": "Pune, Maharashtra",
                "price": 20,
                "price_unit": "piece",
            },
        ).json()
        self.client.post("/api/auth/logout")

        self.signup("buyer@example.com", "buyer")
        enquiry = self.client.post(
            "/api/enquiries",
            json={
                "listing_id": listing["id"],
                "name": "Buyer",
                "email": "buyer@example.com",
                "message": "Is this available?",
            },
        )
        self.assertEqual(enquiry.status_code, 200)
        reference = enquiry.json()["reference"]
        self.client.post("/api/auth/logout")

        self.client.post(
            "/api/auth/login",
            json={
                "email": "seller@example.com",
                "password": "strong-password-123",
                "role": "seller",
                "remember_me": False,
            },
        )
        seller_enquiries = self.client.get("/api/enquiries").json()
        self.assertEqual([item["reference"] for item in seller_enquiries], [reference])
        self.client.put(
            f"/api/enquiries/{reference}/respond",
            json={"response": "Yes, it is available."},
        )
        self.client.post("/api/auth/logout")

        self.client.post(
            "/api/auth/login",
            json={
                "email": "buyer@example.com",
                "password": "strong-password-123",
                "role": "buyer",
                "remember_me": False,
            },
        )
        self.assertEqual(self.client.get("/api/enquiries").json()[0]["seller_response"], "Yes, it is available.")

    def test_condition_changes_drive_assessment_recommendations_without_affecting_other_materials(self):
        self.signup("conditions@example.com", "seller")
        assessment = self.client.post(
            "/api/assessments/open",
            json={"sample_id": "sample-mixed-renovation"},
        ).json()
        materials = assessment["materials"]
        selected_conditions = ["Good / Reusable", "Damaged", "Mixed", "Contaminated"]
        for material, condition in zip(materials, selected_conditions):
            material["assessment_condition"] = condition
            material["condition"] = condition
        self.client.put(
            f"/api/assessments/{assessment['assessment_id']}/materials",
            json={"materials": materials, "status": "Condition assessment saved"},
        )

        recommendations = self.client.get(
            f"/api/recommendations?assessment_id={assessment['assessment_id']}"
        ).json()
        self.assertEqual(
            [(item["condition"], item["route"], item["note"]) for item in recommendations],
            [
                ("Good / Reusable", "Direct reuse", "Suitable for reuse after a basic quality check."),
                ("Damaged", "Repair, processing or recycling", "Check the damage; repair or send for recycling."),
                ("Mixed", "Separated assessment", "Sort the materials before reuse or recycling."),
                ("Contaminated", "Special handling assessment", "Remove contaminants or send for suitable disposal."),
            ],
        )
        self.assertEqual(recommendations[0]["explanation"], "Material is suitable for reuse after a basic quality check.")
        self.assertEqual(recommendations[1]["explanation"], "Assess the damage before repair or recycling.")
        self.assertEqual(recommendations[2]["explanation"], "Separate and assess the material before choosing a recovery route.")
        self.assertEqual(recommendations[3]["explanation"], "Assess hazards before handling, reuse or disposal.")

        untouched_assessment = self.client.post(
            "/api/assessments/open",
            json={"sample_id": "sample-concrete-demolition"},
        ).json()
        default_recommendations = self.client.get(
            f"/api/recommendations?assessment_id={untouched_assessment['assessment_id']}"
        ).json()
        self.assertEqual(default_recommendations[0]["condition"], "Requires Inspection")
        self.assertEqual(
            default_recommendations[0]["note"],
            next(
                item["note"]
                for item in load_data()["recommendations"]
                if item["material_id"] == default_recommendations[0]["material_id"]
            ),
        )


if __name__ == "__main__":
    unittest.main()
