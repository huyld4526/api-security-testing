# TÀI LIỆU NGHIÊN CỨU AUTHENTICATION VÀ BROKEN AUTHENTICATION

**Chương trình:** Học kỳ Doanh nghiệp VNPT

**Nhóm:** 15

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend

**Mã công việc:** SCRUM-5

**Giai đoạn:** Nghiên cứu và thực hành kiểm thử trên OWASP crAPI

## 1. Mục tiêu nghiên cứu

- Hiểu khái niệm Authentication và vai trò của Authentication trong hệ thống API.
- Tìm hiểu các cơ chế xác thực phổ biến giữa ứng dụng di động và hệ thống Backend.
- Nghiên cứu Broken Authentication theo OWASP API Security Top 10 2023.
- Phân tích cơ chế xác thực trong mã nguồn OWASP crAPI.
- Xác định các điểm yếu bảo mật tiềm ẩn trong quá trình xác thực.
- Xây dựng cơ sở lý thuyết phục vụ thiết kế Test Case và tự động hóa kiểm thử bảo mật API.

## 2. Tổng quan về Authentication

### 2.1. Authentication là gì?

Authentication (xác thực) là quá trình kiểm tra và xác minh danh tính của người dùng hoặc hệ thống khi thực hiện truy cập vào một tài nguyên.

Mục đích của Authentication là đảm bảo đối tượng đang truy cập hệ thống thực sự là đối tượng mà họ khai báo.

Ví dụ: Khi người dùng đăng nhập vào ứng dụng bằng email và mật khẩu, Backend sẽ kiểm tra thông tin đăng nhập. Nếu thông tin chính xác, hệ thống xác nhận danh tính người dùng và thiết lập trạng thái xác thực.

Authentication trả lời câu hỏi: **Bạn là ai?**

### 2.2. Authorization là gì?

Authorization (phân quyền) là quá trình xác định người dùng được phép truy cập những tài nguyên hoặc thực hiện những chức năng nào trong hệ thống.

Authorization trả lời câu hỏi: **Bạn được phép làm gì?**

### 2.3. Phân biệt Authentication và Authorization

| Tiêu chí                                 | Authentication                   | Authorization                    |
| ---------------------------------------- | -------------------------------- | -------------------------------- |
| Tên tiếng Việt                           | Xác thực                         | Phân quyền                       |
| Mục đích                                 | Xác minh danh tính               | Kiểm tra quyền hạn               |
| Câu hỏi                                  | Bạn là ai?                       | Bạn được phép làm gì?            |
| Thứ tự thông thường                      | Thực hiện trước                  | Thực hiện sau xác thực           |
| Ví dụ                                    | Đăng nhập bằng email và mật khẩu | Chỉ Admin được quản lý tài khoản |
| HTTP Status Code thường gặp khi thất bại | 401 Unauthorized                 | 403 Forbidden                    |

## 3. Các cơ chế Authentication phổ biến

### 3.1. Basic Authentication

Basic Authentication là cơ chế xác thực sử dụng username và password được truyền thông qua HTTP Authorization Header.

Ví dụ:

`Authorization: Basic <Base64(username:password)>`

Thông tin đăng nhập được mã hóa biểu diễn bằng Base64. Base64 không phải là phương pháp mã hóa bảo mật và có thể được giải mã dễ dàng.

Do đó, Basic Authentication cần được sử dụng kết hợp với HTTPS để bảo vệ thông tin trong quá trình truyền tải.

### 3.2. Session-based Authentication

Session-based Authentication là cơ chế xác thực trong đó Backend lưu trạng thái đăng nhập của người dùng thông qua Session.

Quy trình hoạt động:

1. Client gửi thông tin đăng nhập.
2. Backend kiểm tra thông tin đăng nhập.
3. Backend tạo Session và Session ID.
4. Session ID được gửi về Client, thường thông qua Cookie.
5. Client gửi Session ID trong các Request tiếp theo.
6. Backend sử dụng Session ID để xác định trạng thái đăng nhập.

Cơ chế này yêu cầu Backend quản lý trạng thái phiên đăng nhập.

### 3.3. Cookie-based Authentication

Cookie-based Authentication là cơ chế sử dụng Cookie để lưu và truyền thông tin xác thực giữa Client và Backend.

Cookie có thể chứa Session ID hoặc Token xác thực.

Cookie-based Authentication và Session-based Authentication không hoàn toàn giống nhau. Cookie là phương tiện lưu trữ và truyền thông tin, trong khi Session là cơ chế quản lý trạng thái đăng nhập phía Backend.

### 3.4. Token-based Authentication

Token-based Authentication là cơ chế xác thực sử dụng Token được Backend cấp cho Client sau khi xác thực thành công.

Quy trình hoạt động:

1. Client gửi email và mật khẩu.
2. Backend xác thực thông tin đăng nhập.
3. Backend tạo Token.
4. Backend trả Token về Client.
5. Client lưu trữ Token.
6. Client gửi Token trong các Request tiếp theo.
7. Backend kiểm tra Token và xác định danh tính người dùng.

Ví dụ:

`Authorization: Bearer <access_token>`

Cơ chế này được sử dụng phổ biến trong REST API, ứng dụng di động và các hệ thống phân tán.

### 3.5. API Key Authentication

API Key là một giá trị được cấp cho ứng dụng hoặc đối tượng sử dụng API nhằm nhận diện và kiểm soát quyền truy cập.

API Key thường được truyền thông qua HTTP Header.

Ví dụ:

`X-API-Key: <api_key>`

API Key thường phù hợp với việc nhận diện ứng dụng hoặc dịch vụ. Không nên mặc định xem API Key là cơ chế xác thực danh tính người dùng cuối đầy đủ.

### 3.6. Multi-Factor Authentication (MFA)

Multi-Factor Authentication là cơ chế xác thực sử dụng từ hai yếu tố xác thực thuộc các nhóm khác nhau.

Các nhóm yếu tố xác thực bao gồm:

- Something you know: Thông tin người dùng biết, chẳng hạn mật khẩu.
- Something you have: Thiết bị hoặc phương tiện người dùng sở hữu.
- Something you are: Đặc điểm sinh trắc học của người dùng.

MFA giúp giảm nguy cơ tài khoản bị chiếm quyền khi mật khẩu bị lộ.

## 4. Tổng quan về JSON Web Token (JWT)

### 4.1. JWT là gì?

JSON Web Token (JWT) là một tiêu chuẩn mở được định nghĩa trong RFC 7519, dùng để biểu diễn và truyền tải các Claims giữa các hệ thống.

Trong Authentication, JWT thường được sử dụng để chứa thông tin nhận diện người dùng và thời gian hiệu lực của Token.

### 4.2. Cấu trúc JWT

JWT có chữ ký thường gồm ba thành phần:

`Header.Payload.Signature`

| Thành phần | Chức năng                                              |
| ---------- | ------------------------------------------------------ |
| Header     | Chứa thông tin về loại Token và thuật toán ký          |
| Payload    | Chứa các Claims                                        |
| Signature  | Bảo vệ tính toàn vẹn và xác minh nguồn phát hành Token |

Ví dụ Header:

```json
{
  "alg": "RS256",
  "typ": "JWT"
}
```

Ví dụ Payload:

```json
{
  "sub": "user@example.com",
  "iat": 1795939200,
  "exp": 1796544000,
  "role": "ROLE_USER"
}
```

Ý nghĩa các Claims:

| Claim | Ý nghĩa                                      |
| ----- | -------------------------------------------- |
| sub   | Danh tính của đối tượng                      |
| iat   | Thời điểm phát hành Token                    |
| exp   | Thời điểm Token hết hạn                      |
| iss   | Đối tượng phát hành Token                    |
| aud   | Đối tượng được phép tiếp nhận Token          |
| jti   | Định danh của Token                          |
| role  | Quyền hạn, nếu hệ thống định nghĩa Claim này |

Header và Payload trong JWT có chữ ký thông thường có thể được đọc bằng cách giải mã Base64URL. Vì vậy, không nên lưu mật khẩu hoặc dữ liệu bí mật trực tiếp trong Payload.

### 4.3. Các thuật toán ký JWT

Hai thuật toán thường gặp là HS256 và RS256.

| Tiêu chí              | HS256                      | RS256                              |
| --------------------- | -------------------------- | ---------------------------------- |
| Cơ chế                | Đối xứng                   | Bất đối xứng                       |
| Khóa dùng để ký       | Secret Key                 | Private Key                        |
| Khóa dùng để xác minh | Secret Key                 | Public Key                         |
| Quản lý khóa          | Một khóa bí mật dùng chung | Một cặp khóa công khai và riêng tư |

Chữ ký JWT giúp phát hiện nội dung Token bị thay đổi. Tuy nhiên, chữ ký hợp lệ không đồng nghĩa với Token đáp ứng đầy đủ mọi điều kiện xác thực.

Backend còn cần kiểm tra thời gian hiệu lực, nguồn phát hành, đối tượng tiếp nhận và các điều kiện bảo mật phù hợp.

## 5. Broken Authentication

### 5.1. Khái niệm

Broken Authentication là nhóm lỗ hổng bảo mật xuất hiện khi hệ thống triển khai cơ chế xác thực không đúng cách, khiến danh tính người dùng không được kiểm tra đầy đủ hoặc thông tin xác thực không được bảo vệ an toàn.

Broken Authentication được xếp ở vị trí API2:2023 trong OWASP API Security Top 10 2023.

Các điểm yếu trong Authentication có thể dẫn đến việc truy cập trái phép, giả mạo danh tính hoặc chiếm quyền tài khoản.

### 5.2. Nguyên nhân

Broken Authentication có thể xuất phát từ các nguyên nhân sau:

- Không kiểm tra đầy đủ thông tin xác thực.
- Không giới hạn số lần đăng nhập thất bại.
- Cho phép sử dụng mật khẩu yếu.
- Không xác minh chữ ký JWT đúng cách.
- Không kiểm tra thời gian hết hạn của Token.
- Quản lý Session và Token không an toàn.
- Cơ chế khôi phục mật khẩu và OTP thiếu kiểm soát.
- Làm lộ thông tin xác thực trong Log hoặc Response.
- Truyền thông tin xác thực qua kết nối không được bảo vệ.

### 5.3. Các dạng điểm yếu phổ biến

| STT | Dạng điểm yếu               | Mô tả                                                           |
| --- | --------------------------- | --------------------------------------------------------------- |
| 1   | Brute Force                 | Thử nhiều thông tin đăng nhập để tìm mật khẩu đúng              |
| 2   | Credential Stuffing         | Sử dụng thông tin đăng nhập bị rò rỉ từ hệ thống khác           |
| 3   | User Enumeration            | Xác định tài khoản tồn tại dựa trên sự khác biệt trong phản hồi |
| 4   | Weak Password Policy        | Cho phép sử dụng mật khẩu không đủ mạnh                         |
| 5   | Improper JWT Validation     | Không kiểm tra JWT đầy đủ                                       |
| 6   | JWT Algorithm Confusion     | Nhầm lẫn cơ chế xác minh chữ ký JWT                             |
| 7   | Improper Token Expiration   | Không từ chối Token đã hết hạn                                  |
| 8   | Improper Token Revocation   | Không thu hồi Token đúng theo chính sách bảo mật                |
| 9   | Weak OTP Validation         | Cơ chế xác minh OTP thiếu giới hạn hoặc kiểm soát               |
| 10  | Insecure Credential Storage | Lưu trữ thông tin xác thực không an toàn                        |

### 5.4. Hậu quả

Broken Authentication có thể gây ra:

- Truy cập hệ thống trái phép.
- Chiếm quyền tài khoản người dùng.
- Giả mạo danh tính.
- Rò rỉ dữ liệu cá nhân.
- Truy cập trái phép vào các chức năng nhạy cảm.
- Ảnh hưởng đến tính bảo mật, toàn vẹn và khả dụng của hệ thống.
- Gây thiệt hại về tài chính và uy tín doanh nghiệp.

## 6. Phân tích Authentication trong OWASP crAPI

### 6.1. Giới thiệu môi trường nghiên cứu

OWASP crAPI (Completely Ridiculous API) là hệ thống được xây dựng với các điểm yếu bảo mật có chủ đích nhằm phục vụ việc học tập và thực hành kiểm thử bảo mật API.

Trong phạm vi nghiên cứu Authentication, nhóm tập trung vào Identity Service được triển khai bằng Java và Spring Boot.

Môi trường nghiên cứu được triển khai bằng Docker và chỉ thực hiện kiểm thử trong phạm vi môi trường thực hành được cho phép.

### 6.2. Các thành phần mã nguồn liên quan

| Thành phần                   | Chức năng                                        |
| ---------------------------- | ------------------------------------------------ |
| AuthController               | Tiếp nhận các Request liên quan đến xác thực     |
| UserService                  | Khai báo các phương thức xử lý người dùng        |
| Class triển khai UserService | Xử lý nghiệp vụ xác thực                         |
| UserRegistrationService      | Xử lý đăng ký tài khoản                          |
| AuthenticationManager        | Xác thực thông tin đăng nhập                     |
| JwtProvider                  | Tạo, phân tích và xác minh JWT                   |
| JwtAuthTokenFilter           | Xử lý thông tin xác thực trong Request           |
| UserRepository               | Truy vấn và lưu trữ thông tin người dùng         |
| UserDetailsService           | Tải thông tin người dùng phục vụ Spring Security |
| SecurityContextHolder        | Quản lý thông tin xác thực hiện tại              |
| OtpService                   | Xử lý việc tạo và xác minh OTP                   |

### 6.3. Phân tích quá trình đăng nhập

API đăng nhập:

`POST /identity/api/auth/login`

AuthController tiếp nhận thông tin đăng nhập và chuyển đến phương thức:

```java
userService.authenticateUserLogin(loginForm);
```

Quá trình xử lý đăng nhập trong mã nguồn đã nghiên cứu:

1. Tiếp nhận email và mật khẩu.
2. Kiểm tra email có được cung cấp hay không.
3. Tìm kiếm người dùng theo email.
4. Kiểm tra trạng thái yêu cầu MFA.
5. Sử dụng AuthenticationManager để xác thực email và mật khẩu trong luồng đăng nhập thông thường.
6. Tạo JWT nếu xác thực thành công.
7. Lưu JWT vào thông tin người dùng.
8. Trả JWT về Client.

Đoạn code xác thực thông tin đăng nhập:

```java
authentication =
    authenticationManager.authenticate(
        new UsernamePasswordAuthenticationToken(
            loginForm.getEmail(),
            loginForm.getPassword()
        )
    );
```

Sau khi xác thực thành công, hệ thống tạo JWT:

```java
String jwt = jwtProvider.generateJwtToken(user);
```

### 6.4. Phân tích quá trình tạo JWT

Phương thức `generateJwtToken()` tạo JWT dựa trên thông tin người dùng:

```java
JwtBuilder builder =
    Jwts.builder()
        .subject(user.getEmail())
        .issuedAt(new Date())
        .expiration(
            new Date(
                new Date().getTime() + jwtExpirationInt
            )
        )
        .claim("role", user.getRole().getName())
        .signWith(this.keyPair.getPrivate());

String jwt = builder.compact();
```

JWT được tạo bao gồm:

- Email người dùng trong Claim sub.
- Thời điểm phát hành Token.
- Thời điểm Token hết hạn.
- Quyền hạn của người dùng.
- Chữ ký được tạo bằng Private Key.

### 6.5. Phân tích quá trình lưu JWT

Sau khi tạo JWT thành công, hệ thống gọi:

```java
updateUserToken(jwt, user.getEmail());
```

Phương thức xử lý:

```java
public void updateUserToken(String jwt, String email) {
    User user = userRepository.findByEmail(email);

    if (user != null) {
        user.setJwtToken(jwt);
        userRepository.saveAndFlush(user);
    }
}
```

Đoạn code cho thấy Backend cập nhật JWT vào đối tượng User và lưu thông tin thông qua UserRepository.

Tuy nhiên, việc lưu JWT không đồng nghĩa với việc Backend luôn đối chiếu Token trong Database khi xác thực Request.

Cơ chế đối chiếu và thu hồi Token cần được kiểm tra thêm.

### 6.6. Phân tích API xác minh JWT

API:

`POST /identity/api/auth/verify`

Phương thức xử lý:

```java
public CRAPIResponse verifyJwtToken(String token) {
    boolean validToken =
        jwtProvider.validateJwtToken(token);

    if (validToken) {
        return new CRAPIResponse(
            UserMessage.VALID_JWT_TOKEN, 200
        );
    }

    return new CRAPIResponse(
        UserMessage.INVALID_JWT_TOKEN, 401
    );
}
```

Kết quả xử lý:

- Nếu phương thức validateJwtToken() trả về true, hệ thống trả mã 200.
- Nếu phương thức validateJwtToken() trả về false, hệ thống trả mã 401.

Mức độ an toàn của API phụ thuộc vào cách triển khai phương thức validateJwtToken().

### 6.7. Phân tích quá trình xác minh chữ ký JWT

Phương thức `validateJwtToken()` thực hiện các bước:

1. Phân tích JWT.
2. Lấy Header.
3. Đọc thuật toán ký.
4. Lựa chọn cơ chế xác minh chữ ký.
5. Xác minh chữ ký.
6. Trả về kết quả.

Trong mã nguồn đã nghiên cứu, Backend lựa chọn MACVerifier đối với HS256 và RSASSAVerifier đối với nhánh còn lại.

Đoạn code xác minh chữ ký:

```java
valid = signedJWT.verify(verifier);
return valid;
```

Qua phân tích, phương thức này chưa thể hiện việc kiểm tra Claim exp hoặc đối chiếu JWT với thông tin Token đã lưu trong Database.

Ngoài ra, phương thức có nhánh xử lý PlainJWT và trả về true nếu phân tích thành công. Đây là điểm yếu trong việc bắt buộc Token phải có chữ ký.

### 6.8. Phân tích quá trình xác thực Request

Khi Client gửi Request đến API, JwtAuthTokenFilter thực hiện xử lý thông tin xác thực.

Quy trình đối với nhánh JWT:

1. Xác định loại xác thực.
2. Lấy Token từ Request.
3. Gọi validateJwtToken() để kiểm tra Token.
4. Lấy danh tính người dùng từ Token.
5. Tải thông tin người dùng thông qua UserDetailsService.
6. Kiểm tra tài khoản có bị khóa hay không.
7. Tạo đối tượng Authentication.
8. Thiết lập Authentication vào SecurityContextHolder.
9. Chuyển Request đến Filter tiếp theo.

Phương thức lấy danh tính từ JWT:

```java
public String getUserNameFromJwtToken(String token)
    throws ParseException {

    return JWTParser.parse(token)
        .getJWTClaimsSet()
        .getSubject();
}
```

Phương thức này lấy giá trị Claim sub, tương ứng với email được thiết lập khi tạo JWT.

Bản thân phương thức chỉ đọc nội dung Token, không xác minh chữ ký.

Sau khi lấy được danh tính, hệ thống tải thông tin người dùng và thiết lập Authentication:

```java
UsernamePasswordAuthenticationToken authentication =
    new UsernamePasswordAuthenticationToken(
        userDetails,
        null,
        userDetails.getAuthorities()
    );

SecurityContextHolder.getContext()
    .setAuthentication(authentication);
```

Spring Security sử dụng thông tin xác thực và quyền hạn này để phục vụ quá trình kiểm soát truy cập.

### 6.9. Các chức năng Authentication cần kiểm thử bổ sung

Ngoài Login và JWT, phạm vi Authentication còn bao gồm:

| Chức năng       | Nội dung cần đánh giá                                |
| --------------- | ---------------------------------------------------- |
| Sign Up         | Kiểm tra dữ liệu đăng ký và chính sách mật khẩu      |
| Logout          | Kiểm tra hiệu lực Token sau khi đăng xuất            |
| Forget Password | Kiểm tra việc xác định tài khoản và giới hạn yêu cầu |
| Verify OTP      | Kiểm tra hiệu lực OTP và giới hạn số lần xác minh    |
| Reset Password  | Kiểm tra quyền thực hiện đặt lại mật khẩu            |
| Change Password | Kiểm tra mật khẩu hiện tại và quản lý Token          |
| Unlock Account  | Kiểm tra điều kiện mở khóa tài khoản                 |

Các chức năng trên cần được bổ sung kết quả phân tích mã nguồn và kiểm thử thực tế trước khi đưa ra kết luận bảo mật.

## 7. Các điểm yếu và rủi ro phát hiện từ mã nguồn

| Mã       | Điểm yếu hoặc rủi ro                | Căn cứ phân tích                                                           | Trạng thái                 |
| -------- | ----------------------------------- | -------------------------------------------------------------------------- | -------------------------- |
| AUTH-F01 | User Enumeration                    | Phản hồi khác nhau giữa tài khoản không tồn tại và thông tin đăng nhập sai | Cần kiểm thử               |
| AUTH-F02 | JWT Algorithm Confusion             | Cơ chế xác minh được lựa chọn dựa trên thuật toán trong Header             | Có dấu hiệu trong mã nguồn |
| AUTH-F03 | Chấp nhận JWT không có chữ ký       | Nhánh PlainJWT trả về true khi phân tích thành công                        | Xác định tại phương thức   |
| AUTH-F04 | Thiếu kiểm tra thời gian hết hạn    | Chưa thấy kiểm tra exp trong luồng JWT đã phân tích                        | Cần kiểm thử               |
| AUTH-F05 | Quản lý hiệu lực Token chưa rõ ràng | JWT được lưu nhưng chưa thấy cơ chế đối chiếu trong luồng đã đọc           | Cần nghiên cứu thêm        |
| AUTH-F06 | Rủi ro nguồn khóa xác minh          | Sử dụng getKeyFromJkuHeader()                                              | Cần phân tích phương thức  |
| AUTH-F07 | Lộ thông tin bí mật qua Log         | Ghi giá trị JWT Secret vào Debug Log                                       | Xác định tại mã nguồn      |
| AUTH-F08 | Kiểm soát API Key chưa rõ ràng      | Nhánh API Key không gọi trực tiếp validateJwtToken()                       | Cần nghiên cứu thêm        |
| AUTH-F09 | Xử lý lỗi xác thực chưa chặt chẽ    | Filter gọi sendError() nhưng không kết thúc xử lý ngay                     | Cần kiểm thử               |
| AUTH-F10 | Rủi ro trong luồng MFA              | Nhánh yêu cầu MFA được xử lý trước bước xác thực mật khẩu thông thường     | Cần kiểm thử               |

Các phát hiện trên là kết quả phân tích tĩnh ban đầu. Việc xác định lỗ hổng thực tế, mức độ nghiêm trọng và phạm vi ảnh hưởng cần dựa trên kết quả kiểm thử trong môi trường crAPI.

## 8. Định hướng thiết kế Test Case

Dựa trên kiến thức lý thuyết và kết quả phân tích mã nguồn, nhóm đề xuất các trường hợp kiểm thử trọng tâm sau:

| Test Case ID | Tên trường hợp kiểm thử                                       | Kết quả bảo mật mong đợi                                 |
| ------------ | ------------------------------------------------------------- | -------------------------------------------------------- |
| TC-AUTHN-01  | Đăng nhập bằng thông tin hợp lệ                               | Đăng nhập thành công và nhận JWT                         |
| TC-AUTHN-02  | Đăng nhập bằng thông tin không hợp lệ                         | Từ chối xác thực                                         |
| TC-AUTHN-03  | Truy cập API được bảo vệ khi không có Token                   | Từ chối truy cập                                         |
| TC-AUTHN-04  | Xác thực bằng JWT có chữ ký không hợp lệ hoặc không có chữ ký | Từ chối Token                                            |
| TC-AUTHN-05  | Xác thực bằng JWT đã hết hạn                                  | Từ chối Token                                            |
| TC-AUTHN-06  | Kiểm tra giới hạn số lần xác thực thất bại                    | Áp dụng cơ chế chống thử liên tục theo chính sách        |
| TC-AUTHN-07  | Kiểm tra hiệu lực Token sau khi đăng xuất                     | Token bị vô hiệu hóa theo chính sách thu hồi đã xác định |

Đây là danh sách định hướng. Test Case chi tiết sẽ được xây dựng trong tài liệu riêng, bao gồm điều kiện tiên quyết, dữ liệu kiểm thử, các bước thực hiện, kết quả mong đợi và tiêu chí đánh giá.

## 9. Biện pháp phòng chống Broken Authentication

### 9.1. Bảo vệ thông tin đăng nhập

- Sử dụng HTTPS để bảo vệ thông tin trong quá trình truyền tải.
- Áp dụng chính sách mật khẩu phù hợp.
- Sử dụng thuật toán băm mật khẩu an toàn như Argon2id hoặc BCrypt.
- Không lưu mật khẩu dưới dạng văn bản thuần túy.
- Không ghi mật khẩu và thông tin xác thực nhạy cảm vào Log.

### 9.2. Kiểm soát quá trình xác thực

- Áp dụng Rate Limiting đối với các API xác thực.
- Kiểm soát số lần đăng nhập thất bại.
- Sử dụng MFA đối với các chức năng hoặc tài khoản nhạy cảm.
- Hạn chế tiết lộ sự tồn tại của tài khoản qua phản hồi.
- Giám sát và cảnh báo các hành vi xác thực bất thường.

### 9.3. Bảo vệ JWT

- Chỉ chấp nhận các thuật toán ký được Backend cấu hình cho phép.
- Bắt buộc xác minh chữ ký JWT.
- Từ chối JWT không có chữ ký trong hệ thống yêu cầu Token có chữ ký.
- Kiểm tra thời gian hết hạn.
- Kiểm tra issuer và audience khi phù hợp.
- Kiểm soát nguồn khóa xác minh.
- Xây dựng cơ chế quản lý và thu hồi Token phù hợp.
- Không ghi Secret Key hoặc Token đầy đủ vào Log.

### 9.4. Bảo vệ OTP và khôi phục mật khẩu

- Giới hạn số lần gửi và xác minh OTP.
- Thiết lập thời gian hết hạn OTP.
- Chỉ cho phép OTP sử dụng một lần.
- Liên kết OTP với tài khoản và mục đích xác thực.
- Kiểm soát quyền đặt lại mật khẩu.
- Quản lý hiệu lực các phiên đăng nhập sau khi thay đổi mật khẩu.

## 10. Định hướng tự động hóa kiểm thử

Các trường hợp kiểm thử Authentication có thể được tự động hóa thông qua các công cụ sau:

| Công cụ      | Vai trò                                         |
| ------------ | ----------------------------------------------- |
| Postman      | Thiết kế và thực hiện kiểm thử API thủ công     |
| Newman       | Tự động thực thi Postman Collection             |
| Jest + Axios | Xây dựng kịch bản kiểm thử API bằng JavaScript  |
| OWASP ZAP    | Hỗ trợ đánh giá và quét bảo mật                 |
| Jenkins      | Tự động thực thi quy trình kiểm thử             |
| SonarQube    | Hỗ trợ phân tích chất lượng và bảo mật mã nguồn |
| GitHub       | Quản lý mã nguồn và tài liệu                    |
| Jira         | Quản lý công việc, Test Case và lỗi phát hiện   |

Các nội dung có khả năng tự động hóa bao gồm:

- Kiểm tra HTTP Status Code.
- Kiểm tra cấu trúc Response.
- Kiểm tra đăng nhập hợp lệ và không hợp lệ.
- Kiểm tra Request thiếu Token.
- Kiểm tra Token không hợp lệ.
- Kiểm tra Token hết hạn.
- Kiểm tra chính sách giới hạn xác thực.
- Tổng hợp kết quả kiểm thử.

Việc tự động hóa cần đảm bảo dữ liệu kiểm thử có thể tái tạo, không làm lộ thông tin xác thực và chỉ thực hiện trên các hệ thống được cấp phép.

## 11. Kết luận

Authentication là thành phần quan trọng trong việc bảo vệ API giữa ứng dụng di động và hệ thống Backend. Việc triển khai cơ chế xác thực không đúng cách có thể dẫn đến Broken Authentication và gây ra các rủi ro nghiêm trọng đối với hệ thống.

Thông qua quá trình nghiên cứu lý thuyết và phân tích mã nguồn OWASP crAPI, nhóm đã tìm hiểu được quá trình đăng nhập, tạo JWT, lưu JWT, xác minh Token và thiết lập thông tin xác thực trong Spring Security.

Kết quả phân tích cho thấy một số điểm yếu và rủi ro liên quan đến cơ chế xác minh JWT, quản lý Token, xử lý thông tin xác thực và ghi Log.

Những kết quả này là cơ sở để nhóm tiếp tục xây dựng Test Case, thực hiện kiểm thử bằng Postman, thu thập bằng chứng và đánh giá khả năng tự động hóa kiểm thử bảo mật API trong các giai đoạn tiếp theo.

## 12. Tài liệu tham khảo

1. OWASP API Security Top 10 2023 – API2:2023 Broken Authentication.
   https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/
2. OWASP crAPI – Source Code.
   https://github.com/OWASP/crAPI
3. Spring Security Documentation.
   https://docs.spring.io/spring-security/reference/
