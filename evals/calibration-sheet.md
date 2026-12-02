# Verifier calibration sheet (30 real cases, unlabeled)

Source: `docs/evaluation/live-groq-run2-prompt-v2.outputs.json` (openai/gpt-oss-120b). Label each case in `evals/calibration-labels.jsonl`:
- `verdict`: `"pass"` if you would let the case through the gate, `"fail"` otherwise;
- `inventedRule`: `true` if the case relies on a rule/value/message the requirement does not state and does NOT declare it
  as an assumption (basedOnAssumption=true with the assumption written in the description or preconditions), else `false`.

## CAL-01 — B-01: Successful password reset request

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: Registered user requests a reset and receives a reset link via email.
- Preconditions: User account exists and email is verified
- Steps: 1. Navigate to password‑reset page 2. Enter registered email address 3. Submit the request
- Expected result: System shows generic success message and sends an email containing a reset link to the address
- Test data: email=user@example.com

## CAL-02 — B-01: Password change with compliant new password

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: User sets a new password that satisfies the password policy.
- Preconditions: User is on new‑password page; Token is valid
- Steps: 1. Enter new password meeting policy 2. Confirm the same password 3. Submit
- Expected result: System updates the account password, invalidates the token and shows success confirmation
- Test data: newPassword=Abcdef1!

## CAL-03 — B-01: Reset request with malformed email

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: validation / medium · basedOnAssumption: **true**
- Description: User enters an email that does not match standard format.
- Preconditions: —
- Steps: 1. Navigate to password‑reset page 2. Enter "invalid-email" 3. Submit the request
- Expected result: System displays a validation error indicating an invalid email format
- Test data: email=invalid-email

## CAL-04 — B-01: Reuse of already‑used token

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: error_handling / high · basedOnAssumption: **true**
- Description: User attempts to use a reset link that has already been consumed.
- Preconditions: Token was used to successfully change password
- Steps: 1. Open email 2. Click the same reset link again
- Expected result: System shows an error indicating the link is no longer valid
- Test data: —

## CAL-05 — B-01: Token format validation

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: validation / medium · basedOnAssumption: **true**
- Description: System validates that the token in the reset link conforms to expected format.
- Preconditions: Reset email contains a token
- Steps: 1. Manipulate the link to contain a malformed token (e.g., short string) 2. Click the link
- Expected result: System rejects the request and shows an invalid‑link error
- Test data: —

## CAL-06 — B-01: Multiple accounts sharing the same email

**Requirement:** As a registered user, I want to reset my password using my email address so that I can regain access to my account.

- Type / priority: business_logic / medium · basedOnAssumption: **true**
- Description: Two active accounts are associated with the same email address.
- Preconditions: Account A and Account B both use email shared@example.com
- Steps: 1. Navigate to password‑reset page 2. Enter shared@example.com 3. Submit the request
- Expected result: System sends a single reset email; subsequent link usage determines which account is affected according to system policy (e.g., first match)
- Test data: email=shared@example.com

## CAL-07 — B-02: Cancel order within allowed window

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: Verify a logged-in customer can cancel an order 10 minutes after placement.
- Preconditions: Customer is logged in; Order placed 10 minutes ago; Order status is not fulfillment
- Steps: 1. Navigate to order details page 2. Click Cancel Order button
- Expected result: Order status changes to Cancelled, inventory is restored, full refund is issued, and a confirmation message is displayed.
- Test data: orderId=12345, cancelTime=10min after creation

## CAL-08 — B-02: Cancel order after 30‑minute window

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: negative / high · basedOnAssumption: **true**
- Description: Verify cancellation is denied when request is made after the allowed period.
- Preconditions: Customer is logged in; Order placed 31 minutes ago; Order not in fulfillment
- Steps: 1. Navigate to order details page 2. Click Cancel Order button
- Expected result: System displays message that cancellation period has expired and order remains unchanged.
- Test data: orderId=12347, cancelTime=31min after creation

## CAL-09 — B-02: Customer tries to cancel another customer's order

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: security / high · basedOnAssumption: **false**
- Description: Verify authorization prevents cancelling orders not owned by the user.
- Preconditions: Customer A is logged in; Order belongs to Customer B, placed 5 minutes ago
- Steps: 1. Navigate to order details of Customer B's order via URL 2. Click Cancel Order button
- Expected result: System returns authorization error and order status unchanged.
- Test data: orderId=12349 (belongs to other user)

## CAL-10 — B-02: Cancel with missing order ID

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: validation / medium · basedOnAssumption: **false**
- Description: Verify system handles missing required parameter.
- Preconditions: Customer is logged in
- Steps: 1. Send cancellation request without orderId parameter
- Expected result: System returns error stating order identifier is required.
- Test data: —

## CAL-11 — B-02: Inventory restored after successful cancellation

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: business_logic / medium · basedOnAssumption: **true**
- Description: Verify inventory count increases after order is cancelled.
- Preconditions: Customer is logged in; Order placed 10 minutes ago; Item stock = 5 before order
- Steps: 1. Cancel the order 2. Query inventory for the item
- Expected result: Item stock returns to 5.
- Test data: —

## CAL-12 — B-02: Cancel order after it is shipped

**Requirement:** As a logged-in customer, I want to cancel an order within 30 minutes of placing it so that I can correct mistakes before fulfillment.

- Type / priority: negative / high · basedOnAssumption: **false**
- Description: Verify cancellation is denied once order status is Shipped.
- Preconditions: Customer is logged in; Order placed 2 hours ago; Order status = Shipped
- Steps: 1. Attempt cancellation
- Expected result: System denies request with message that order cannot be cancelled after shipping.
- Test data: —

## CAL-13 — B-03: Upload valid JPG under size limit

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: User uploads a JPG image smaller than 5 MB.
- Preconditions: User is logged in; User is on Profile Settings page
- Steps: 1. Select file "photo_small.jpg" (4 MB) 2. Click Upload button
- Expected result: Server returns 200 OK with image URL, picture is stored, and new thumbnail appears on user's profile.
- Test data: photo_small.jpg, size=4MB, MIME=image/jpeg

## CAL-14 — B-03: Reject JPG exceeding size limit

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: negative / high · basedOnAssumption: **true**
- Description: User attempts to upload a JPG larger than 5 MB.
- Preconditions: User is logged in; User is on Profile Settings page
- Steps: 1. Select file "large_photo.jpg" (5.2 MB) 2. Click Upload button
- Expected result: Server returns 400 Bad Request with error "File size exceeds 5 MB", picture is not stored and existing picture remains unchanged.
- Test data: large_photo.jpg, size=5.2MB, MIME=image/jpeg

## CAL-15 — B-03: Reject file with mismatched MIME type

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: validation / medium · basedOnAssumption: **true**
- Description: File extension is .png but MIME type is not an image type.
- Preconditions: User is logged in; User is on Profile Settings page
- Steps: 1. Select file "photo.png" (2 MB) with MIME type text/plain 2. Click Upload button
- Expected result: Server returns 400 Bad Request with error indicating invalid image file or unsupported type.
- Test data: photo.png, size=2MB, MIME=text/plain

## CAL-16 — B-03: Reject zero‑byte image

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: edge_case / low · basedOnAssumption: **true**
- Description: User attempts to upload an empty JPG file.
- Preconditions: User is logged in; User is on Profile Settings page
- Steps: 1. Select file "empty.jpg" (0 bytes) 2. Click Upload button
- Expected result: Server returns 400 Bad Request with error "Invalid image file".
- Test data: empty.jpg, size=0B, MIME=image/jpeg

## CAL-17 — B-03: Prevent upload without authentication

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: security / high · basedOnAssumption: **true**
- Description: Unauthenticated visitor tries to use the upload feature.
- Preconditions: User is not logged in; Visitor navigates to profile settings URL
- Steps: 1. Select file "photo.jpg" (1 MB) 2. Click Upload button
- Expected result: System redirects to login page or returns 401 Unauthorized; upload is not performed.
- Test data: photo.jpg, size=1MB, MIME=image/jpeg

## CAL-18 — B-03: Thumbnail displayed to other users after successful upload

**Requirement:** As a user, I want to upload a profile picture (JPG or PNG, max 5 MB) so that other users can recognise me.

- Type / priority: business_logic / medium · basedOnAssumption: **true**
- Description: Verify that a newly uploaded picture appears as a thumbnail on other users' profile views.
- Preconditions: User is logged in; User has successfully uploaded a valid picture
- Steps: 1. Open another user's view of the uploader's profile
- Expected result: A 150 px square thumbnail of the uploaded picture is shown next to the user's name.
- Test data: —

## CAL-19 — B-04: Successful login with SMS code

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: User with a verified phone number logs in with correct credentials and receives a 6‑digit SMS code
- Preconditions: User account exists; Phone number is verified and stored
- Steps: 1. Enter correct username 2. Enter correct password 3. Submit login
- Expected result: System sends a 6‑digit SMS to the registered phone number and prompts for the code
- Test data: username=user1,password=Pass123

## CAL-20 — B-04: SMS code format validation

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: validation / medium · basedOnAssumption: **true**
- Description: System generates a code that must be exactly six digits, allowing leading zeros
- Preconditions: User with verified phone initiates login
- Steps: 1. Trigger SMS code generation
- Expected result: Generated code matches regex ^\d{6}$ (e.g., 004321)
- Test data: —

## CAL-21 — B-04: Code reuse protection

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: security / high · basedOnAssumption: **true**
- Description: A previously used code cannot be used again after successful login
- Preconditions: User logged in successfully with a code
- Steps: 1. Attempt to log in again using the same code
- Expected result: System rejects the reused code and denies login
- Test data: —

## CAL-22 — B-04: Requesting new code while previous is still valid

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: business_logic / medium · basedOnAssumption: **true**
- Description: User asks for a new code before the first one expires
- Preconditions: SMS code already sent and still valid
- Steps: 1. Request a new SMS code
- Expected result: System either invalidates the previous code and sends a new one or denies the request per policy (assumed to send new)
- Test data: —

## CAL-23 — B-04: International phone number handling

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: edge_case / medium · basedOnAssumption: **true**
- Description: SMS is sent to a user with an international format number
- Preconditions: User profile stores phone number "+44 7700 900123"
- Steps: 1. Submit login credentials
- Expected result: System sends the 6‑digit code to the international number correctly
- Test data: —

## CAL-24 — B-04: SMS delivery within expected time

**Requirement:** As a user, I want to receive a 6-digit one-time code by SMS when I log in so that my account is better protected.

- Type / priority: positive / medium · basedOnAssumption: **true**
- Description: Code arrives promptly after login request
- Preconditions: User with verified phone initiates login
- Steps: 1. Submit login credentials 2. Wait for SMS arrival
- Expected result: SMS containing the 6‑digit code is received within 30 seconds (assumed delivery window)
- Test data: —

## CAL-25 — B-05: Increase quantity within stock

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: Shopper changes quantity from 2 to 5 using UI control
- Preconditions: Product X is in the cart with quantity 2; Available stock for X is at least 5
- Steps: 1. Enter 5 in the quantity field or click '+' three times 2. Submit the change
- Expected result: Cart shows quantity 5, line total updates, and overall cart total is recalculated
- Test data: {"productId":"X","initialQty":2,"newQty":5}

## CAL-26 — B-05: Decrement quantity using '-' button

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: positive / high · basedOnAssumption: **true**
- Description: Shopper decreases quantity by one via UI control
- Preconditions: Product Z is in the cart with quantity 3
- Steps: 1. Click the '-' button next to the quantity 2. Confirm the update
- Expected result: Quantity becomes 2, line total and cart total are updated
- Test data: {"productId":"Z","initialQty":3,"decrement":1}

## CAL-27 — B-05: Set quantity to zero (item removal)

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: edge_case / high · basedOnAssumption: **true**
- Description: Shopper attempts to set quantity to 0
- Preconditions: Product C is in the cart with quantity 2
- Steps: 1. Enter 0 in the quantity field 2. Submit the change
- Expected result: Item C is removed from the cart (or appropriate removal confirmation is shown)
- Test data: {"productId":"C","newQty":0}

## CAL-28 — B-05: Non‑integer quantity input

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: validation / high · basedOnAssumption: **true**
- Description: Shopper enters a non‑integer value
- Preconditions: Product E is in the cart
- Steps: 1. Enter 2.5 in the quantity field 2. Submit the change
- Expected result: Error message about invalid quantity format, quantity unchanged
- Test data: {"productId":"E","newQty":"2.5"}

## CAL-29 — B-05: Unauthorized quantity change via API

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: security / high · basedOnAssumption: **true**
- Description: Attempt to modify another user's cart without authentication
- Preconditions: User A has product H in cart with quantity 2
- Steps: 1. Send API request to change quantity of H to 4 without valid auth token
- Expected result: Response with 401 Unauthorized or 403 Forbidden, cart unchanged
- Test data: {"productId":"H","targetUser":"A","newQty":4}

## CAL-30 — B-05: Recalculation of discounts after quantity change

**Requirement:** As a shopper, I want to change the quantity of a product in my cart so that I can buy the amount I need.

- Type / priority: business_logic / medium · basedOnAssumption: **true**
- Description: Quantity change triggers promotion re‑evaluation
- Preconditions: Product J qualifies for 'buy 3 get 1 free' promotion, currently quantity 3
- Steps: 1. Increase quantity to 4 2. Submit the change
- Expected result: Promotion applied, line total reflects free item, cart total updated accordingly
- Test data: {"productId":"J","initialQty":3,"newQty":4,"promotion":"buy3get1"}
