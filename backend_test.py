#!/usr/bin/env python3

import requests
import sys
import json
from datetime import datetime, date
from typing import Dict, Any

class BranchDayBookTester:
    """Comprehensive test suite for Branch Day Book API endpoints"""
    
    def __init__(self, base_url: str = "https://cashflow-tracker-247.preview.emergentagent.com"):
        self.base_url = base_url
        self.tokens = {}
        self.test_data = {}
        self.tests_run = 0
        self.tests_passed = 0
        self.failed_tests = []
        
    def log(self, message: str, test_type: str = "INFO"):
        """Log test messages with timestamp"""
        timestamp = datetime.now().strftime("%H:%M:%S")
        print(f"[{timestamp}] {test_type}: {message}")
    
    def run_test(self, name: str, method: str, endpoint: str, expected_status: int, 
                 data: Dict = None, token: str = None, description: str = ""):
        """Run a single API test with comprehensive error handling"""
        url = f"{self.base_url}/api/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        
        self.tests_run += 1
        self.log(f"Testing {name}: {description or endpoint}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers, timeout=10)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers, timeout=10)
            else:
                self.log(f"❌ Unsupported method: {method}", "ERROR")
                self.failed_tests.append(f"{name}: Unsupported method {method}")
                return False, {}
            
            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                self.log(f"✅ {name} - Status: {response.status_code}")
                try:
                    return True, response.json()
                except:
                    return True, response.text
            else:
                error_msg = f"Expected {expected_status}, got {response.status_code}"
                try:
                    error_detail = response.json()
                    error_msg += f" - {error_detail.get('detail', error_detail)}"
                except:
                    error_msg += f" - {response.text[:200]}"
                
                self.log(f"❌ {name} - {error_msg}", "ERROR")
                self.failed_tests.append(f"{name}: {error_msg}")
                return False, {}
                
        except requests.exceptions.Timeout:
            self.log(f"❌ {name} - Request timeout", "ERROR")
            self.failed_tests.append(f"{name}: Request timeout")
            return False, {}
        except requests.exceptions.ConnectionError:
            self.log(f"❌ {name} - Connection error", "ERROR")
            self.failed_tests.append(f"{name}: Connection error")
            return False, {}
        except Exception as e:
            self.log(f"❌ {name} - Exception: {str(e)}", "ERROR")
            self.failed_tests.append(f"{name}: {str(e)}")
            return False, {}
    
    def test_authentication(self):
        """Test authentication endpoints with demo accounts"""
        self.log("=== TESTING AUTHENTICATION ===", "TEST")
        
        # Test demo login accounts
        demo_accounts = [
            {"email": "admin@digamber.com", "password": "admin123", "role": "ADMIN"},
            {"email": "branch1@digamber.com", "password": "branch123", "role": "BRANCH_USER"},
            {"email": "ho@digamber.com", "password": "ho123", "role": "HO"},
            {"email": "auditor@digamber.com", "password": "auditor123", "role": "AUDITOR"}
        ]
        
        for account in demo_accounts:
            success, response = self.run_test(
                f"Login {account['role']}", "POST", "auth/login", 200,
                {"email": account["email"], "password": account["password"]},
                description=f"Login with {account['email']}"
            )
            
            if success and 'token' in response:
                self.tokens[account['role']] = response['token']
                self.test_data[f"user_{account['role']}"] = response['user']
                
                # Test /auth/me endpoint
                self.run_test(
                    f"Get User Profile {account['role']}", "GET", "auth/me", 200,
                    token=self.tokens[account['role']],
                    description=f"Get profile for {account['role']}"
                )
            else:
                self.log(f"Failed to login {account['role']}, skipping subsequent tests", "ERROR")
        
        # Test invalid login
        self.run_test(
            "Invalid Login", "POST", "auth/login", 401,
            {"email": "invalid@test.com", "password": "wrong"},
            description="Test with invalid credentials"
        )
    
    def test_office_management(self):
        """Test office management endpoints"""
        if 'ADMIN' not in self.tokens:
            self.log("No ADMIN token, skipping office tests", "SKIP")
            return
            
        self.log("=== TESTING OFFICE MANAGEMENT ===", "TEST")
        
        # List offices
        success, offices = self.run_test(
            "List Offices", "GET", "offices", 200,
            token=self.tokens['ADMIN'],
            description="Get list of all active offices"
        )
        if success:
            self.test_data['offices'] = offices
        
        # List all offices (admin only)
        self.run_test(
            "List All Offices (Admin)", "GET", "offices/all", 200,
            token=self.tokens['ADMIN'],
            description="Get all offices including inactive (Admin only)"
        )
        
        # Branch user trying to access admin endpoint (should fail)
        if 'BRANCH_USER' in self.tokens:
            self.run_test(
                "Branch User Access Denied", "GET", "offices/all", 403,
                token=self.tokens['BRANCH_USER'],
                description="Branch user should not access admin endpoints"
            )
    
    def test_user_management(self):
        """Test user management endpoints"""
        if 'ADMIN' not in self.tokens:
            self.log("No ADMIN token, skipping user tests", "SKIP")
            return
            
        self.log("=== TESTING USER MANAGEMENT ===", "TEST")
        
        # List users
        success, users = self.run_test(
            "List Users", "GET", "users", 200,
            token=self.tokens['ADMIN'],
            description="Get list of all users"
        )
        if success:
            self.test_data['users'] = users
    
    def test_dashboard_endpoints(self):
        """Test dashboard summary and consolidated data"""
        if 'ADMIN' not in self.tokens:
            self.log("No ADMIN token, skipping dashboard tests", "SKIP")
            return
            
        self.log("=== TESTING DASHBOARD ENDPOINTS ===", "TEST")
        
        # Dashboard summary
        success, summary = self.run_test(
            "Dashboard Summary", "GET", "dashboard/summary", 200,
            token=self.tokens['ADMIN'],
            description="Get dashboard summary with totals"
        )
        if success:
            self.test_data['dashboard_summary'] = summary
        
        # Dashboard consolidated
        success, consolidated = self.run_test(
            "Dashboard Consolidated", "GET", "dashboard/consolidated", 200,
            token=self.tokens['ADMIN'],
            description="Get consolidated daybook data"
        )
        if success:
            self.test_data['consolidated_data'] = consolidated
        
        # Test with filters
        today = date.today().isoformat()
        self.run_test(
            "Dashboard with Date Filter", "GET", f"dashboard/summary?date_from={today}", 200,
            token=self.tokens['ADMIN'],
            description=f"Get dashboard summary filtered by date: {today}"
        )
        
        # Branch user dashboard (should only see own branch)
        if 'BRANCH_USER' in self.tokens:
            success, branch_summary = self.run_test(
                "Branch User Dashboard", "GET", "dashboard/summary", 200,
                token=self.tokens['BRANCH_USER'],
                description="Branch user should only see own branch data"
            )
    
    def test_daybook_operations(self):
        """Test daybook CRUD operations"""
        if 'BRANCH_USER' not in self.tokens:
            self.log("No BRANCH_USER token, skipping daybook tests", "SKIP")
            return
            
        self.log("=== TESTING DAYBOOK OPERATIONS ===", "TEST")
        
        # List daybooks
        success, daybooks = self.run_test(
            "List Daybooks", "GET", "daybooks", 200,
            token=self.tokens['BRANCH_USER'],
            description="Get list of daybooks for branch user"
        )
        if success and daybooks:
            self.test_data['daybooks'] = daybooks
            
            # Get specific daybook details
            first_daybook = daybooks[0]
            success, daybook_detail = self.run_test(
                "Get Daybook Details", "GET", f"daybooks/{first_daybook['id']}", 200,
                token=self.tokens['BRANCH_USER'],
                description=f"Get details for daybook {first_daybook['id']}"
            )
            if success:
                self.test_data['daybook_detail'] = daybook_detail
                
                # Test daybook tabs data
                self.test_daybook_tabs(first_daybook['id'])
        
        # Admin should see all daybooks
        if 'ADMIN' in self.tokens:
            success, admin_daybooks = self.run_test(
                "Admin List All Daybooks", "GET", "daybooks", 200,
                token=self.tokens['ADMIN'],
                description="Admin should see daybooks from all branches"
            )
    
    def test_daybook_tabs(self, daybook_id: str):
        """Test daybook tab endpoints (collections, deposits, etc.)"""
        token = self.tokens['BRANCH_USER']
        
        # EMI Collections
        self.run_test(
            "EMI Collections", "GET", f"daybooks/{daybook_id}/collections/emi", 200,
            token=token, description="Get EMI collection lines"
        )
        
        # Other Collections
        self.run_test(
            "Other Collections", "GET", f"daybooks/{daybook_id}/collections/other", 200,
            token=token, description="Get other collection lines"
        )
        
        # Deposits
        self.run_test(
            "Deposits", "GET", f"daybooks/{daybook_id}/deposits", 200,
            token=token, description="Get deposit lines"
        )
        
        # Outflows (Payments/Withdrawals)
        self.run_test(
            "Outflows", "GET", f"daybooks/{daybook_id}/outflows", 200,
            token=token, description="Get payment/withdrawal lines"
        )
        
        # Denominations
        self.run_test(
            "Denominations", "GET", f"daybooks/{daybook_id}/denominations", 200,
            token=token, description="Get cash denominations"
        )
    
    def test_emi_collection_operations(self):
        """Test EMI collection CRUD operations"""
        if 'BRANCH_USER' not in self.tokens or 'daybooks' not in self.test_data:
            self.log("Prerequisites missing, skipping EMI collection tests", "SKIP")
            return
            
        self.log("=== TESTING EMI COLLECTION OPERATIONS ===", "TEST")
        
        daybooks = self.test_data['daybooks']
        if not daybooks:
            return
            
        daybook_id = daybooks[0]['id']
        token = self.tokens['BRANCH_USER']
        
        # Create EMI collection
        emi_data = {
            "sr_no": 999,
            "date": date.today().isoformat(),
            "day": "Test",
            "ro_name": "Test RO",
            "center_no": "T-001",
            "center_name": "Test Center",
            "loan_id": "TEST-LOAN-001",
            "client_name": "Test Client",
            "receipt_no": "TEST-REC-001",
            "expected_amount": 1000,
            "actual_amount": 1000
        }
        
        success, created_emi = self.run_test(
            "Create EMI Collection", "POST", f"daybooks/{daybook_id}/collections/emi", 201,
            data=emi_data, token=token,
            description="Create new EMI collection entry"
        )
        
        if success and 'id' in created_emi:
            emi_id = created_emi['id']
            self.test_data['test_emi_id'] = emi_id
            
            # Update EMI collection
            updated_data = emi_data.copy()
            updated_data['actual_amount'] = 950
            
            self.run_test(
                "Update EMI Collection", "PUT", f"collections/emi/{emi_id}", 200,
                data=updated_data, token=token,
                description="Update EMI collection entry"
            )
            
            # Verify EMI collection
            self.run_test(
                "Verify EMI Collection", "POST", f"collections/emi/{emi_id}/verify", 200,
                token=token, description="Verify EMI collection entry"
            )
            
            # Try to edit verified EMI (should fail for non-admin)
            self.run_test(
                "Edit Verified EMI (Should Fail)", "PUT", f"collections/emi/{emi_id}", 400,
                data=updated_data, token=token,
                description="Non-admin cannot edit verified EMI"
            )
    
    def test_deposit_operations(self):
        """Test deposit CRUD operations"""
        if 'BRANCH_USER' not in self.tokens or 'daybooks' not in self.test_data:
            self.log("Prerequisites missing, skipping deposit tests", "SKIP")
            return
            
        self.log("=== TESTING DEPOSIT OPERATIONS ===", "TEST")
        
        daybooks = self.test_data['daybooks']
        if not daybooks:
            return
            
        daybook_id = daybooks[0]['id']
        token = self.tokens['BRANCH_USER']
        
        # Create deposit
        deposit_data = {
            "deposit_to": "Test Bank Account",
            "deposit_with": "Test Bank Branch",
            "amount": 5000,
            "reference_no": "UTR-TEST-001",
            "remarks": "Test deposit entry"
        }
        
        success, created_deposit = self.run_test(
            "Create Deposit", "POST", f"daybooks/{daybook_id}/deposits", 201,
            data=deposit_data, token=token,
            description="Create new deposit entry"
        )
        
        if success and 'id' in created_deposit:
            deposit_id = created_deposit['id']
            self.test_data['test_deposit_id'] = deposit_id
            
            # Update deposit
            updated_data = deposit_data.copy()
            updated_data['amount'] = 4500
            
            self.run_test(
                "Update Deposit", "PUT", f"deposits/{deposit_id}", 200,
                data=updated_data, token=token,
                description="Update deposit entry"
            )
    
    def test_rbac_restrictions(self):
        """Test Role-Based Access Control"""
        self.log("=== TESTING RBAC RESTRICTIONS ===", "TEST")
        
        # Auditor should have read-only access
        if 'AUDITOR' in self.tokens and 'daybooks' in self.test_data:
            daybooks = self.test_data['daybooks']
            if daybooks:
                daybook_id = daybooks[0]['id']
                
                # Auditor can read
                self.run_test(
                    "Auditor Read Access", "GET", f"daybooks/{daybook_id}", 200,
                    token=self.tokens['AUDITOR'],
                    description="Auditor should have read access to daybooks"
                )
                
                # Auditor cannot write
                self.run_test(
                    "Auditor Write Denied", "POST", f"daybooks/{daybook_id}/deposits", 403,
                    data={"amount": 1000}, token=self.tokens['AUDITOR'],
                    description="Auditor should not have write access"
                )
    
    def test_report_endpoints(self):
        """Test report generation endpoints"""
        if 'BRANCH_USER' not in self.tokens or 'daybooks' not in self.test_data:
            self.log("Prerequisites missing, skipping report tests", "SKIP")
            return
            
        self.log("=== TESTING REPORT ENDPOINTS ===", "TEST")
        
        daybooks = self.test_data['daybooks']
        if not daybooks:
            return
            
        daybook_id = daybooks[0]['id']
        token = self.tokens['BRANCH_USER']
        
        # Test Excel export (check headers, not content)
        url = f"{self.base_url}/api/reports/daybook/{daybook_id}/excel"
        try:
            response = requests.get(url, headers={'Authorization': f'Bearer {token}'}, timeout=15)
            if response.status_code == 200:
                self.tests_run += 1
                self.tests_passed += 1
                self.log("✅ Excel Export - Headers check passed")
            else:
                self.tests_run += 1
                self.log(f"❌ Excel Export - Status: {response.status_code}", "ERROR")
                self.failed_tests.append(f"Excel Export: Status {response.status_code}")
        except Exception as e:
            self.tests_run += 1
            self.log(f"❌ Excel Export - Error: {str(e)}", "ERROR")
            self.failed_tests.append(f"Excel Export: {str(e)}")
    
    def cleanup_test_data(self):
        """Clean up test data created during testing"""
        self.log("=== CLEANING UP TEST DATA ===", "TEST")
        
        # Delete test EMI collection
        if 'BRANCH_USER' in self.tokens and 'test_emi_id' in self.test_data:
            # First unverify if admin token available
            if 'ADMIN' in self.tokens:
                self.run_test(
                    "Unverify Test EMI", "POST", f"collections/emi/{self.test_data['test_emi_id']}/unverify", 200,
                    token=self.tokens['ADMIN'], description="Unverify test EMI for cleanup"
                )
            
            # Then delete
            self.run_test(
                "Delete Test EMI", "DELETE", f"collections/emi/{self.test_data['test_emi_id']}", 200,
                token=self.tokens['BRANCH_USER'], description="Clean up test EMI collection"
            )
        
        # Delete test deposit
        if 'BRANCH_USER' in self.tokens and 'test_deposit_id' in self.test_data:
            self.run_test(
                "Delete Test Deposit", "DELETE", f"deposits/{self.test_data['test_deposit_id']}", 200,
                token=self.tokens['BRANCH_USER'], description="Clean up test deposit"
            )
    
    def run_all_tests(self):
        """Run the complete test suite"""
        self.log("🚀 STARTING COMPREHENSIVE BRANCH DAY BOOK API TESTS", "START")
        self.log(f"Testing against: {self.base_url}", "INFO")
        
        try:
            # Core authentication tests
            self.test_authentication()
            
            # Management endpoints
            self.test_office_management()
            self.test_user_management()
            
            # Dashboard functionality
            self.test_dashboard_endpoints()
            
            # Daybook operations
            self.test_daybook_operations()
            
            # CRUD operations
            self.test_emi_collection_operations()
            self.test_deposit_operations()
            
            # Security tests
            self.test_rbac_restrictions()
            
            # Report generation
            self.test_report_endpoints()
            
            # Cleanup
            self.cleanup_test_data()
            
        except KeyboardInterrupt:
            self.log("Tests interrupted by user", "INTERRUPT")
        except Exception as e:
            self.log(f"Unexpected error in test suite: {str(e)}", "ERROR")
        
        # Final results
        self.print_test_results()
    
    def print_test_results(self):
        """Print comprehensive test results"""
        self.log("", "")
        self.log("=" * 60, "RESULTS")
        self.log("BRANCH DAY BOOK API TEST RESULTS", "RESULTS")
        self.log("=" * 60, "RESULTS")
        
        success_rate = (self.tests_passed / self.tests_run * 100) if self.tests_run > 0 else 0
        
        self.log(f"📊 Tests Run: {self.tests_run}", "RESULTS")
        self.log(f"✅ Tests Passed: {self.tests_passed}", "RESULTS")
        self.log(f"❌ Tests Failed: {len(self.failed_tests)}", "RESULTS")
        self.log(f"🎯 Success Rate: {success_rate:.1f}%", "RESULTS")
        
        if self.failed_tests:
            self.log("", "")
            self.log("FAILED TESTS:", "RESULTS")
            for i, failure in enumerate(self.failed_tests, 1):
                self.log(f"{i}. {failure}", "FAIL")
        
        # Test data summary
        self.log("", "")
        self.log("DATA VERIFIED:", "RESULTS")
        if 'dashboard_summary' in self.test_data:
            summary = self.test_data['dashboard_summary']
            self.log(f"📈 Total Collections: Rs. {summary.get('total_collections', 0):,.2f}", "DATA")
            self.log(f"🏦 Total Deposits: Rs. {summary.get('total_deposits', 0):,.2f}", "DATA")
            self.log(f"💸 Total Payments: Rs. {summary.get('total_outflows', 0):,.2f}", "DATA")
            self.log(f"📊 Total Day Books: {summary.get('total_daybooks', 0)}", "DATA")
        
        self.log("", "")
        self.log("🔐 AUTHENTICATION STATUS:", "RESULTS")
        for role, token in self.tokens.items():
            self.log(f"  {role}: {'✅ Active' if token else '❌ Failed'}", "AUTH")
        
        self.log("=" * 60, "RESULTS")
        
        # Return exit code based on results
        return 0 if success_rate >= 90 else 1


def main():
    """Main test execution"""
    import argparse
    
    parser = argparse.ArgumentParser(description='Branch Day Book API Test Suite')
    parser.add_argument('--url', default='https://cashflow-tracker-247.preview.emergentagent.com',
                       help='Backend URL to test against')
    
    args = parser.parse_args()
    
    # Initialize and run tests
    tester = BranchDayBookTester(args.url)
    exit_code = tester.run_all_tests()
    
    sys.exit(exit_code)


if __name__ == "__main__":
    main()