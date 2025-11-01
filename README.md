# Reward Autopic

## Branching Strategy

This repository follows a **simple and linear branching model** optimized for small teams and continuous delivery.

| Branch | Purpose | Deployment |
|---------|----------|-------------|
| `main` | Stable, production-ready code | Production |
| `develop` | Active development and integration | Staging |
| `feature/*` | Short-lived branches for new features or fixes | Local / Preview builds |

### Workflow

1. Create feature branches from `develop`:
   ```bash
   git checkout -b feature/my-feature develop
   ```
2. When the feature is complete, open a Pull Request into `develop`.
3. The `develop` branch is continuously deployed to **staging**.
4. Once tested and approved, merge `develop` into `main` for **production** deployment.
5. Use **tags** (e.g., `v1.0.0`, `v1.0.1-staging`) to mark release candidates or production versions.

### Rationale

- Keeps `main` always stable and deployable.
- Keeps development fast and isolated on `develop`.
- Avoids unnecessary long-lived branches (like `staging`), using tags instead for clear release tracking.
