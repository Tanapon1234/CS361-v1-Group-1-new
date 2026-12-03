# V2 Security Notes

เอกสารนี้สรุป security boundary สำหรับ Issue #48

---

## Secret Handling

- Standard CloudFormation mode: database password is managed by RDS and stored in AWS Secrets Manager.
- Dev/free-plan `external-express` mode: Aurora Express Configuration does not allow `ManageMasterUserPassword` during create, so a random master password was generated locally without printing it, applied to the cluster, and stored in AWS Secrets Manager.
- Secret value must not be copied into docs, `.env`, screenshots, GitHub comments, or frontend config.
- It is acceptable to record the secret ARN as an internal backend/runtime reference.
- `DB_SECRET_ARN` must not be exposed to browser-side code.

---

## IAM Role Boundary

Runtime roles are separated by responsibility:

| Role | Allowed baseline |
|---|---|
| Query Lambda role | `rds-data:ExecuteStatement`, `secretsmanager:GetSecretValue` |
| Admin Lambda role | Data API execute and transaction actions, `secretsmanager:GetSecretValue` |
| Import Lambda role | Data API transaction actions, read `landing/*`, write `archive/*` and `metadata/*` |
| Projection Lambda role | Data API read, write `public-serving/*` |

Runtime roles must not use:

- `AdministratorAccess`
- `rds:*`
- `s3:*`
- `secretsmanager:*`
- broad unrelated resource ARNs

---

## Network Boundary

Current deployment (V5, `infra/v2/network.yaml`):

- The system has its own VPC (10.61.0.0/16) with two private subnets in two AZs. There is no internet gateway and no NAT gateway.
- The backend Lambda runs in those subnets and connects to Aurora directly (PostgreSQL, TLS). The DB security group only accepts the Lambda's security group.
- Lambda reaches Secrets Manager through an interface endpoint and S3 through a gateway endpoint. It does not need the internet: Cognito tokens are checked with JWKS keys given at deploy time.
- The only way in from outside is API Gateway.
- The RDS Data API is used from outside the VPC only for migrations, seeds and load tests, with IAM credentials.
- The browser never calls Aurora or Secrets Manager. It reaches S3 only through short-lived presigned URLs (15 minutes) for one object each. Presigned URLs use the regional endpoint (`s3.<region>.amazonaws.com`).

History: the first V2 deployment used an `external-express` Aurora cluster (`VPCNetworkingEnabled=false`) because of an account-plan limit. That cluster was dev/demo only and is no longer used.

---

## Evidence Rules

Allowed evidence:

- CloudFormation stack output without secret values
- Aurora cluster page showing Data API enabled
- Secrets Manager page showing secret name/ARN only
- IAM policy summary
- `SELECT 1` command output through RDS Data API

Forbidden evidence:

- database password
- access key / secret access key
- session token
- full JWT
- screenshots showing secret value
