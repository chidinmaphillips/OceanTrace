;; Freight Token Contract
;; Clarity v2
;; Manages tokens representing freight shipments for tracking, incentives, and governance in maritime logistics

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INSUFFICIENT-BALANCE u101)
(define-constant ERR-INSUFFICIENT-STAKE u102)
(define-constant ERR-MAX-SUPPLY-REACHED u103)
(define-constant ERR-PAUSED u104)
(define-constant ERR-ZERO-ADDRESS u105)
(define-constant ERR-INVALID-AMOUNT u106)
(define-constant ERR-ROLE-NOT-FOUND u107)
(define-constant ERR-BATCH-LIMIT-EXCEEDED u108)

;; Token metadata
(define-constant TOKEN-NAME "OceanTrace Freight Token")
(define-constant TOKEN-SYMBOL "OTFT")
(define-constant TOKEN-DECIMALS u6)
(define-constant MAX-SUPPLY u1000000000) ;; 1B tokens (decimals accounted separately)
(define-constant MAX-BATCH-SIZE u10) ;; Limit batch transfers to 10 recipients

;; Roles for maritime stakeholders
(define-constant ROLE-SHIPPER u1)
(define-constant ROLE-CARRIER u2)
(define-constant ROLE-PORT u3)

;; Contract state
(define-data-var admin principal tx-sender)
(define-data-var paused bool false)
(define-data-var total-supply uint u0)

;; Balances and stakes
(define-map balances principal uint)
(define-map staked-balances principal uint)
(define-map roles principal uint)

;; Events for transparency
(define-data-var last-event-id uint u0)

(define-map events
  { event-id: uint }
  { action: (string-ascii 32), initiator: principal, amount: uint, recipient: (optional principal), timestamp: uint }
)

;; Private helper: is-admin
(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

;; Private helper: ensure not paused
(define-private (ensure-not-paused)
  (asserts! (not (var-get paused)) (err ERR-PAUSED))
)

;; Private helper: log event
(define-private (log-event (action (string-ascii 32)) (amount uint) (recipient (optional principal)))
  (let ((event-id (+ (var-get last-event-id) u1)))
    (map-set events { event-id: event-id }
      { action: action, initiator: tx-sender, amount: amount, recipient: recipient, timestamp: block-height })
    (var-set last-event-id event-id)
    (ok event-id)
  )
)

;; Assign role to a principal
(define-public (assign-role (account principal) (role uint))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (or (is-eq role ROLE-SHIPPER) (is-eq role ROLE-CARRIER) (is-eq role ROLE-PORT)) (err ERR-ROLE-NOT-FOUND))
    (map-set roles account role)
    (ok true)
  )
)

;; Transfer admin rights
(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq new-admin 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (var-set admin new-admin)
    (try! (log-event "transfer-admin" u0 (some new-admin)))
    (ok true)
  )
)

;; Pause/unpause the contract
(define-public (set-paused (pause bool))
  (begin
    (asserts! (is-admin) (err ERR-NOT-AUTHORIZED))
    (var-set paused pause)
    (try! (log-event (if pause "pause" "unpause") u0 none))
    (ok pause)
  )
)

;; Mint new tokens (only admin or shipper)
(define-public (mint (recipient principal) (amount uint))
  (begin
    (asserts! (or (is-admin) (is-eq (default-to u0 (map-get? roles tx-sender)) ROLE-SHIPPER)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not (is-eq recipient 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (let ((new-supply (+ (var-get total-supply) amount)))
      (asserts! (<= new-supply MAX-SUPPLY) (err ERR-MAX-SUPPLY-REACHED))
      (map-set balances recipient (+ amount (default-to u0 (map-get? balances recipient))))
      (var-set total-supply new-supply)
      (try! (log-event "mint" amount (some recipient)))
      (ok true)
    )
  )
)

;; Burn tokens
(define-public (burn (amount uint))
  (begin
    (ensure-not-paused)
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (let ((balance (default-to u0 (map-get? balances tx-sender))))
      (asserts! (>= balance amount) (err ERR-INSUFFICIENT-BALANCE))
      (map-set balances tx-sender (- balance amount))
      (var-set total-supply (- (var-get total-supply) amount))
      (try! (log-event "burn" amount none))
      (ok true)
    )
  )
)

;; Transfer tokens
(define-public (transfer (recipient principal) (amount uint))
  (begin
    (ensure-not-paused)
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (asserts! (not (is-eq recipient 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
    (let ((sender-balance (default-to u0 (map-get? balances tx-sender))))
      (asserts! (>= sender-balance amount) (err ERR-INSUFFICIENT-BALANCE))
      (map-set balances tx-sender (- sender-balance amount))
      (map-set balances recipient (+ amount (default-to u0 (map-get? balances recipient))))
      (try! (log-event "transfer" amount (some recipient)))
      (ok true)
    )
  )
)

;; Batch transfer tokens
(define-public (batch-transfer (recipients (list 10 principal)) (amounts (list 10 uint)))
  (begin
    (ensure-not-paused)
    (asserts! (<= (len recipients) MAX-BATCH-SIZE) (err ERR-BATCH-LIMIT-EXCEEDED))
    (asserts! (is-eq (len recipients) (len amounts)) (err ERR-INVALID-AMOUNT))
    (fold batch-transfer-iter (zip recipients amounts) (ok true))
  )
)

;; Private helper: batch transfer iterator
(define-private (batch-transfer-iter (entry { recipient: principal, amount: uint }) (previous (response bool uint)))
  (match previous
    prev-ok
    (let ((recipient (get recipient entry))
          (amount (get amount entry)))
      (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
      (asserts! (not (is-eq recipient 'SP000000000000000000002Q6VF78)) (err ERR-ZERO-ADDRESS))
      (let ((sender-balance (default-to u0 (map-get? balances tx-sender))))
        (asserts! (>= sender-balance amount) (err ERR-INSUFFICIENT-BALANCE))
        (map-set balances tx-sender (- sender-balance amount))
        (map-set balances recipient (+ amount (default-to u0 (map-get? balances recipient))))
        (try! (log-event "batch-transfer" amount (some recipient)))
        (ok true)))
    prev-err (err prev-err)
  )
)

;; Stake tokens for governance
(define-public (stake (amount uint))
  (begin
    (ensure-not-paused)
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (let ((balance (default-to u0 (map-get? balances tx-sender))))
      (asserts! (>= balance amount) (err ERR-INSUFFICIENT-BALANCE))
      (map-set balances tx-sender (- balance amount))
      (map-set staked-balances tx-sender (+ amount (default-to u0 (map-get? staked-balances tx-sender))))
      (try! (log-event "stake" amount none))
      (ok true)
    )
  )
)

;; Unstake tokens
(define-public (unstake (amount uint))
  (begin
    (ensure-not-paused)
    (asserts! (> amount u0) (err ERR-INVALID-AMOUNT))
    (let ((stake-balance (default-to u0 (map-get? staked-balances tx-sender))))
      (asserts! (>= stake-balance amount) (err ERR-INSUFFICIENT-STAKE))
      (map-set staked-balances tx-sender (- stake-balance amount))
      (map-set balances tx-sender (+ amount (default-to u0 (map-get? balances tx-sender))))
      (try! (log-event "unstake" amount none))
      (ok true)
    )
  )
)

;; Read-only: get balance
(define-read-only (get-balance (account principal))
  (ok (default-to u0 (map-get? balances account)))
)

;; Read-only: get staked balance
(define-read-only (get-staked (account principal))
  (ok (default-to u0 (map-get? staked-balances account)))
)

;; Read-only: get total supply
(define-read-only (get-total-supply)
  (ok (var-get total-supply))
)

;; Read-only: get admin
(define-read-only (get-admin)
  (ok (var-get admin))
)

;; Read-only: check if paused
(define-read-only (is-paused)
  (ok (var-get paused))
)

;; Read-only: get role
(define-read-only (get-role (account principal))
  (ok (default-to u0 (map-get? roles account)))
)

;; Read-only: get event
(define-read-only (get-event (event-id uint))
  (ok (map-get? events { event-id: event-id }))
)