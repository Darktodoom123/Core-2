# Common Patterns

## Reuse Before Writing

Before adding new functionality, look for an existing pattern in the repo (actions, services, components, hooks) and follow it. Add a new dependency only when the change needs it and the repo has no equivalent.

## Design Patterns

### Repository Pattern

Encapsulate data access behind a consistent interface:
- Define standard operations: findAll, findById, create, update, delete
- Concrete implementations handle storage details (database, API, file, etc.)
- Business logic depends on the abstract interface, not the storage mechanism
- Enables easy swapping of data sources and simplifies testing with mocks

### API Response Format

Use a consistent envelope for all API responses:
- Include a success/status indicator
- Include the data payload (nullable on error)
- Include an error message field (nullable on success)
- Include metadata for paginated responses (total, page, limit)

### SOLID Principles

Follow SOLID principles across all architectural designs when possible:
- **S (Single Responsibility)**: Keep units, classes, and components focused on a single concern.
- **O (Open/Closed)**: Open for extension via polymorphism/composition, closed for modification.
- **L (Liskov Substitution)**: Subtypes must fulfill parent contract invariants and expectations.
- **I (Interface Segregation)**: Prefer small, client-specific interfaces and lean TypeScript prop definitions.
- **D (Dependency Inversion)**: Depend on abstractions and interfaces rather than concrete implementations.
- Full guide and rules: see [common-solid-principles.md](./common-solid-principles.md).
