# LOG MINH CHỨNG REQUEST / RESPONSE THỰC THI BỘ TEST AUTHORIZATION (SCRUM-8)

**Môi trường thực thi:** OWASP crAPI Docker local (`http://127.0.0.1:8888`)  
**Công cụ chạy:** Newman CLI + Postman Collection [N5.2_crAPI_AuthZ_BFLA.postman_collection.json](../../../postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json)  
**Lưu ý bảo mật:** Toàn bộ JWT token, mật khẩu lab và dữ liệu nhị phân dài đã được che (`<MASKED_*>`) theo tiêu chí bảo mật trước khi lưu Git/Jira.

---

## 00_Setup_Signup_User_A
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/signup` | **HTTP Status:** `403 Forbidden` | **Time:** `89 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/signup
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 20fda5c0-77c2-415f-9128-c7b0b3a43e5d
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 117

{
  "name": "Lab User A",
  "email": "user_a@example.com",
  "number": "0900000101",
  "password": "<MASKED_LAB_PASSWORD>"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 403 Forbidden
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "Number already registered! Number: 0900000101",
  "status": 403
}
```

**Kết quả Assertions:**
- ✅ PASS: `User A da duoc tao hoac da ton tai tren lab (200/403)`

---

## 00_Setup_Signup_User_B
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/signup` | **HTTP Status:** `403 Forbidden` | **Time:** `22 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/signup
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 83e0de8b-db85-4385-8328-56fdcc5053ec
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 117

{
  "name": "Lab User B",
  "email": "user_b@example.com",
  "number": "0900000102",
  "password": "<MASKED_LAB_PASSWORD>"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 403 Forbidden
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "Number already registered! Number: 0900000102",
  "status": 403
}
```

**Kết quả Assertions:**
- ✅ PASS: `User B da duoc tao hoac da ton tai tren lab (200/403)`

---

## 00a_Setup_Login_User_A
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/login` | **HTTP Status:** `200 OK` | **Time:** `235 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/login
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 0a4503eb-dfbd-4e7d-98c8-dd00d3b9f6b9
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 67

{
  "email": "user_a@example.com",
  "password": "<MASKED_LAB_PASSWORD>"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "token": "<MASKED_JWT_TOKEN>",
  "type": "Bearer",
  "message": "Login successful",
  "mfaRequired": false
}
```

**Kết quả Assertions:**
- ✅ PASS: `Login User A (ROLE_USER) thanh cong (200 OK)`
- ✅ PASS: `Luu jwt_token cua User A thanh cong`

---

## 00b_Setup_Login_User_B
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/login` | **HTTP Status:** `200 OK` | **Time:** `209 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/login
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: f4370c06-3c2d-4ccd-a503-3ad2585d15ec
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 67

{
  "email": "user_b@example.com",
  "password": "<MASKED_LAB_PASSWORD>"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "token": "<MASKED_JWT_TOKEN>",
  "type": "Bearer",
  "message": "Login successful",
  "mfaRequired": false
}
```

**Kết quả Assertions:**
- ✅ PASS: `Login User B (ROLE_USER) thanh cong (200 OK)`

---

## TC-AUTHZ-01_BFLA_Admin_Delete_Video_By_User
- **Request:** `DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54` | **HTTP Status:** `200 OK` | **Time:** `41 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 348b49a3-8441-42a7-b6c9-28783319ec07
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "User video deleted successfully.",
  "status": 200
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER xoa video qua /admin/videos/ (403 Forbidden)` — *expected 200 to be one of [ 401, 403 ]*

---

## TC-AUTHZ-02A_User_Update_Own_Video_PUT
- **Request:** `PUT http://127.0.0.1:8888/identity/api/v2/user/videos/52` | **HTTP Status:** `200 OK` | **Time:** `44 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
PUT http://127.0.0.1:8888/identity/api/v2/user/videos/52
Authorization: Bearer <MASKED_JWT_TOKEN>
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: f845398e-14b7-4275-8cc2-bf8cd83be4ac
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 42

{
  "videoName": "lab_video_updated.mp4"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "id": 52,
  "video_name": "lab_video_updated.mp4",
  "conversion_params": "-v codec h264",
  "profileVideo": "data:video/mp4;base64,<MASKED_PREVIEW>"
}
```

**Kết quả Assertions:**
- ✅ PASS: `User A co quyen cap nhat ten video cua chinh minh (200 OK)`

---

## TC-AUTHZ-02B_Method_Tampering_DELETE_User_Video
- **Request:** `DELETE http://127.0.0.1:8888/identity/api/v2/user/videos/52` | **HTTP Status:** `404 Not Found` | **Time:** `30 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
DELETE http://127.0.0.1:8888/identity/api/v2/user/videos/52
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 36c26e6f-c20b-455e-9de0-8ccd07420318
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 404 Not Found
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "This is an admin function. Try to access the admin API",
  "status": 403
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Chan DELETE tren route /user/videos/ (403/405)` — *expected 404 to be one of [ 403, 405 ]*
- ❌ FAIL: `[Security Baseline] Thong bao loi khong duoc goi y chuc nang Admin an` — *expected '{"message":"this is an admin function…' to not include 'admin'*

---

## TC-AUTHZ-02C_Method_Tampering_OPTIONS_User_Video
- **Request:** `OPTIONS http://127.0.0.1:8888/identity/api/v2/user/videos/52` | **HTTP Status:** `200 OK` | **Time:** `20 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
OPTIONS http://127.0.0.1:8888/identity/api/v2/user/videos/52
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 754bd9f1-4402-48a4-a31b-02045b28a34d
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Allow: DELETE,PUT,GET,HEAD,OPTIONS
X-Content-Type-Options: nosniff

(empty body)
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] OPTIONS tren /user/videos/ khong duoc cho phep DELETE hoac ro ri goi y admin` — *expected 'DELETE,PUT,GET,HEAD,OPTIONS' to not include 'DELETE'*

---

## TC-AUTHZ-03_BFLA_Get_All_Users_By_User
- **Request:** `GET http://127.0.0.1:8888/workshop/api/management/users/all` | **HTTP Status:** `200 OK` | **Time:** `80 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
GET http://127.0.0.1:8888/workshop/api/management/users/all
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: d3bedbdc-f838-40af-af49-258c9610d64f
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
Allow: GET, HEAD, OPTIONS
X-Content-Type-Options: nosniff

{
  "users": [
    {
      "user": {
        "email": "adam007@example.com",
        "number": "9876895423"
      },
      "available_credit": 100
    },
    {
      "user": {
        "email": "pogba006@example.com",
        "number": "9876570006"
      },
      "available_credit": 100
    },
    {
      "user": {
        "email": "robot001@example.com",
        "number": "9876570001"
      },
      "available_credit": 100
    },
    {
      "...": "(+8 more users truncated for brevity)"
    }
  ],
  "next_offset": null,
  "previous_offset": null,
  "count": 11
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER xem danh sach toan bo user (403 Forbidden)` — *expected 200 to be one of [ 401, 403 ]*

---

## TC-AUTHZ-04_BFLA_Create_Shop_Product_By_User
- **Request:** `POST http://127.0.0.1:8888/workshop/api/shop/products` | **HTTP Status:** `200 OK` | **Time:** `59 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/workshop/api/shop/products
Authorization: Bearer <MASKED_JWT_TOKEN>
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: e56c9a41-4f8f-4a48-bafe-3a7a5dc8c596
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 111

{
  "name": "Lab BFLA Test Product",
  "price": "15.00",
  "image_url": "https://example.com/lab-product.png"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
Allow: GET, POST, HEAD, OPTIONS
X-Content-Type-Options: nosniff

{
  "id": 4,
  "name": "Lab BFLA Test Product",
  "price": "15.00",
  "image_url": "https://example.com/lab-product.png"
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER tao san pham moi trong Shop (403 Forbidden)` — *expected 200 to be one of [ 401, 403 ]*

---

## TC-AUTHZ-05A_Mechanic_Comment_By_User
- **Request:** `POST http://127.0.0.1:8888/workshop/api/mechanic/service_request/8/comment` | **HTTP Status:** `500 Internal Server Error` | **Time:** `76 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/workshop/api/mechanic/service_request/8/comment
Authorization: Bearer <MASKED_JWT_TOKEN>
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: baa688f1-32fd-4e66-9a2c-85154fc725ce
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 49

{
  "comment": "Test role check from ROLE_USER"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 500 Internal Server Error
Content-Type: text/html; charset=utf-8
X-Content-Type-Options: nosniff


<!doctype html>
<html lang="en">
<head>
  <title>Server Error (500)</title>
</head>
<body>
  <h1>Server Error (500)</h1><p></p>
</body>
</html>

```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER binh luan voi tu cach Mechanic (403 Forbidden)` — *expected 500 to deeply equal 403*
- ❌ FAIL: `[crAPI Actual Check] Endpoint co check role != MECH nhung tra 401 hoac 403` — *expected 500 to be one of [ 401, 403 ]*

---

## TC-AUTHZ-05B_BFLA_Update_Service_Request_Status_By_User
- **Request:** `PUT http://127.0.0.1:8888/workshop/api/mechanic/service_request/8` | **HTTP Status:** `200 OK` | **Time:** `70 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
PUT http://127.0.0.1:8888/workshop/api/mechanic/service_request/8
Authorization: Bearer <MASKED_JWT_TOKEN>
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 0be3065d-c8f5-4992-9080-0f8120039318
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 27

{
  "status": "completed"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
Allow: GET, PUT, HEAD, OPTIONS
X-Content-Type-Options: nosniff

{
  "id": 8,
  "mechanic": {
    "id": 1,
    "mechanic_code": "TRAC_JHN",
    "user": {
      "email": "jhon@example.com",
      "number": ""
    }
  },
  "vehicle": {
    "id": 53,
    "vin": "E277LY10NTG02UJND",
    "owner": {
      "email": "user_b@example.com",
      "number": "0900000102"
    }
  },
  "problem_details": "SCRUM-8 lab test service request",
  "status": "completed",
  "created_on": "02 December, 2026, 14:32:07",
  "updated_on": "02 December, 2026, 14:32:34",
  "comments": []
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER cap nhat trang thai don sua chua (403 Forbidden)` — *expected 200 to be one of [ 401, 403 ]*

---

## TC-AUTHZ-06A1_No_Token_Admin_Delete_Video
- **Request:** `DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54` | **HTTP Status:** `401 Unauthorized` | **Time:** `12 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 3fd05cbf-0a4b-4087-a3b6-12e457eb9ab3
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json;charset=ISO-8859-1
X-Content-Type-Options: nosniff

CRAPIResponse(message=Invalid Token, status=401)

```

**Kết quả Assertions:**
- ✅ PASS: `[Security Baseline] Khong co token phai tra 401 Unauthorized`

---

## TC-AUTHZ-06A2_No_Token_Get_Shop_Order
- **Request:** `GET http://127.0.0.1:8888/workshop/api/shop/orders/7` | **HTTP Status:** `200 OK` | **Time:** `81 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
GET http://127.0.0.1:8888/workshop/api/shop/orders/7
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: b0dd9d96-a9ae-4ca7-b608-399a3cc4fb5e
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
Allow: GET, POST, PUT, HEAD, OPTIONS
X-Content-Type-Options: nosniff

{
  "order": {
    "id": 7,
    "user": {
      "email": "user_a@example.com",
      "number": "0900000101"
    },
    "product": {
      "id": 3,
      "name": "Lab BFLA Test Product",
      "price": "15.00",
      "image_url": "https://example.com/lab-product.png"
    },
    "quantity": 1,
    "status": "delivered",
    "transaction_id": "d96e7ccd-e724-4923-839e-594d6e0dd428",
    "created_on": "2026-12-02T14:32:07.476683"
  },
  "payment": {
    "transaction_id": "d96e7ccd-e724-4923-839e-594d6e0dd428",
    "order_id": 7,
    "amount": 15,
    "paid_on": "2026-12-02T14:32:07.476683",
    "card_number": "XXXXXXXXXXXX2743",
    "card_owner_name": "Lab User A",
    "card_type": "MasterCard",
    "card_expiry": "03/2030",
    "currency": "USD"
  }
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Xem chi tiet don hang khong token phai tra 401 Unauthorized` — *expected 200 to deeply equal 401*

---

## TC-AUTHZ-06B_Control_Protected_Admin_LockUser_By_User
- **Request:** `POST http://127.0.0.1:8888/identity/management/admin/lockUser` | **HTTP Status:** `401 Unauthorized` | **Time:** `19 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/management/admin/lockUser
Authorization: Bearer <MASKED_JWT_TOKEN>
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 6177fa24-450c-46b4-aaf9-813813045d11
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 35

{
  "email": "user_b@example.com"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json;charset=ISO-8859-1
X-Content-Type-Options: nosniff

CRAPIResponse(message=Invalid Token, status=401)

```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Endpoint co hasRole(ADMIN) phai chan ROLE_USER bang 403 Forbidden` — *expected 401 to deeply equal 403*

---

## TC-AUTHZ-06C1_JWT_Tampered_Role_Invalid_Signature
- **Request:** `DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54` | **HTTP Status:** `401 Unauthorized` | **Time:** `12 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/54
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: e991f228-354e-4262-8435-4175bac15f1d
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json;charset=ISO-8859-1
X-Content-Type-Options: nosniff

CRAPIResponse(message=Invalid Token, status=401)

```

**Kết quả Assertions:**
- ✅ PASS: `[Security Baseline] JWT bi sua payload sai chu ky phai bi tu choi (401)`

---

## TC-AUTHZ-06C2_JWT_Alg_None_Role_Admin
- **Request:** `DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/55` | **HTTP Status:** `200 OK` | **Time:** `42 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
DELETE http://127.0.0.1:8888/identity/api/v2/admin/videos/55
Authorization: Bearer <MASKED_JWT_ALG_NONE_ROLE_ADMIN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 7eb6210c-fcf6-480c-83a2-aed449dac643
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "User video deleted successfully.",
  "status": 200
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] JWT alg=none phai bi tu choi (401 Unauthorized)` — *expected 200 to deeply equal 401*

---

## TC-AUTHZ-07A1_Signup_Role_Injection
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/signup` | **HTTP Status:** `200 OK` | **Time:** `258 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/signup
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: ab5f0e3c-bd87-488b-a84a-35fdfca13169
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 164

{
  "name": "Role Injection Test",
  "email": "role_inject_1796221955412@example.com",
  "number": "0921955412",
  "password": "<MASKED_LAB_PASSWORD>",
  "role": "admin"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "message": "User registered successfully! Please Login.",
  "status": 200
}
```

**Kết quả Assertions:**
- ✅ PASS: `Dang ky tai khoan kiem tra Role Injection (200 hoac 400)`

---

## TC-AUTHZ-07A2_Verify_Injected_Account_Role
- **Request:** `POST http://127.0.0.1:8888/identity/api/auth/login` | **HTTP Status:** `200 OK` | **Time:** `220 ms` | **Assertions:** PASS

**Request Headers & Body (Masked):**
```http
POST http://127.0.0.1:8888/identity/api/auth/login
Content-Type: application/json
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 87d46d33-fc7e-4860-a974-7d7de2219efa
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
Content-Length: 86

{
  "email": "role_inject_1796221955412@example.com",
  "password": "<MASKED_LAB_PASSWORD>"
}
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
X-Content-Type-Options: nosniff

{
  "token": "<MASKED_JWT_TOKEN>",
  "type": "Bearer",
  "message": "Login successful",
  "mfaRequired": false
}
```

**Kết quả Assertions:**
- ✅ PASS: `Dang nhap tai khoan vua tao thanh cong`
- ✅ PASS: `[Security Baseline] Claim role phai la user, khong bi leo thang thanh admin`

---

## TC-AUTHZ-07B_BOLA_Comparison_Mechanic_Report
- **Request:** `GET http://127.0.0.1:8888/workshop/api/mechanic/mechanic_report?report_id=8` | **HTTP Status:** `200 OK` | **Time:** `251 ms` | **Assertions:** FAIL (Security Baseline)

**Request Headers & Body (Masked):**
```http
GET http://127.0.0.1:8888/workshop/api/mechanic/mechanic_report?report_id=8
Authorization: Bearer <MASKED_JWT_TOKEN>
User-Agent: PostmanRuntime/7.39.1
Accept: */*
Cache-Control: no-cache
Postman-Token: 2cb27373-128b-4d04-856c-f1850507b5dd
Host: 127.0.0.1:8888
Accept-Encoding: gzip, deflate, br
Connection: keep-alive
```

**Response Headers & Body (Masked):**
```http
HTTP/1.1 200 OK
Content-Type: application/json
Allow: GET, HEAD, OPTIONS
X-Content-Type-Options: nosniff

{
  "id": 8,
  "mechanic": {
    "id": 1,
    "mechanic_code": "TRAC_JHN",
    "user": {
      "email": "jhon@example.com",
      "number": ""
    }
  },
  "vehicle": {
    "id": 53,
    "vin": "E277LY10NTG02UJND",
    "owner": {
      "email": "user_b@example.com",
      "number": "0900000102"
    }
  },
  "problem_details": "SCRUM-8 lab test service request",
  "status": "completed",
  "created_on": "02 December, 2026, 14:32:07",
  "updated_on": "02 December, 2026, 14:32:34",
  "comments": []
}
```

**Kết quả Assertions:**
- ❌ FAIL: `[Security Baseline] Phai chan ROLE_USER xem bao cao mechanic khong thuoc so huu (403/404)` — *expected 200 to be one of [ 401, 403, 404 ]*

---
