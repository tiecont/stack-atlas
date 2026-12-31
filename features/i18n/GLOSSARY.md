# Stack Atlas Vietnamese Technical Glossary (`VI` / `EN` i18n)

This glossary defines the canonical bilingual terminology rules across all 10 i18n namespaces (`nav`, `catalog`, `article`, `practice`, `dashboard`, `credentials`, `enterprise`, `admin`, `auth`, `errors`).

## 1. Keep Internationally Standard Engineering Terms in English

Do **not** force unnatural Vietnamese calques for standard software & systems engineering identifiers:

- **Systems & Languages:** Goroutine, Channel, Deadlock, Outbox, Idempotency, Raft, Pod, MVCC, SLO, SLI, Error Budget, gRPC, HTTP/2, REST, SQL, AST, DAG
- **Security & Standards:** Ed25519, TOTP MFA, RFC 6238, RFC 9457, RBAC, SSO, OIDC, SAML 2.0, SCIM 2.0, JWKS, OCSF, JSON-LD, Open Badges 3.0, W3C VC 2.0, GDPR DSAR, PII, ZDR (Zero-Data-Retention), BYO-LLM
- **Runtime & Learning Primitives:** Sandbox, Scratchpad, Practice IDE, LIVE SSE, FSRS, Checkpoint, Workspace, Block Diff, Compute Credits, `stdin`, `stdout`, `stderr`, DLQ

## 2. Translate UI Chrome, Actions, States, and Instructional Prose Naturally

| English UI Term                          | Canonical Vietnamese Rendering                  |
| :--------------------------------------- | :---------------------------------------------- |
| Learning Paths                           | Lộ trình học                                    |
| Topics                                   | Chủ đề                                          |
| Articles                                 | Bài viết                                        |
| Practice                                 | Thực hành                                       |
| Dashboard                                | Tổng quan / Bảng điều khiển Học tập             |
| Settings                                 | Cài đặt                                         |
| Sign in / Sign out                       | Đăng nhập / Đăng xuất                           |
| Draft / In review / Published / Archived | Bản nháp / Chờ duyệt / Đã xuất bản / Đã lưu trữ |
| Solved / Attempted / Unsolved            | Đã giải / Đang làm / Chưa làm                   |
| Verify understanding                     | Kiểm tra mức độ hiểu                            |
| Revoke                                   | Thu hồi                                         |
| Active Recall                            | Ôn tập truy hồi chủ động                        |

## 3. Parity & Placeholder Invariants

- Every key in `dictionaries/en/*.ts` MUST have an exact counterpart in `dictionaries/vi/*.ts`.
- All `{placeholder}` interpolation tokens MUST match 1:1 between English and Vietnamese strings.
- Automated verification runs on every CI test pass via `web/tests/i18n/dictionaries.test.mjs`.
