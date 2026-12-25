# SOLID Principles Rule

> Apply SOLID principles across all backend (PHP/Laravel) and frontend (React/TypeScript) development whenever designing new components, services, or refactoring existing modules. Balance SOLID with pragmatism to avoid over-engineering trivial code.

---

## Core Principles

### 1. Single Responsibility Principle (SRP)
*A class, module, or component should have one, and only one, reason to change.*

#### Backend (PHP / Laravel)
- **Controllers**: Restrict to HTTP transport logic (authentication checks, request decoding/validation binding, dispatching to domain services/actions, and returning JSON/Inertia responses). Keep controllers thin.
- **Form Requests**: Encapsulate authorization and validation rules separately from controller methods.
- **Action / Service Classes**: Encapsulate single business operations (e.g., `CreateDispatchAction`, `CalculateFareService`, `SyncWorkforceAvailabilityAction`).
- **Eloquent Models**: Restrict to persistence, relationships, attribute casting, and local scopes. Do not embed third-party API orchestration, PDF rendering, or complex billing workflows inside models.
- **Jobs / Listeners**: Dedicated to asynchronous side effects and event processing.

#### Frontend (React / TypeScript)
- **UI Components**: Focus exclusively on rendering layout and handling direct user interactions.
- **Custom Hooks**: Extract complex state management, data fetching, WebSocket subscriptions (e.g., Echo/Reverb channels), and side effects into focused hooks (e.g., `useLiveDispatch`, `useDebounce`).
- **Utilities / Transformers**: Keep formatting, mathematical calculations, and data normalization in pure, standalone helper functions.

---

### 2. Open/Closed Principle (OCP)
*Software entities should be open for extension, but closed for modification.*

#### Backend (PHP / Laravel)
- Use **Interfaces / Contracts** and the **Strategy Pattern** or **Driver Pattern** for features subject to variation (e.g., notification channels, payment gateways, dispatch assignment algorithms, export formats).
- Avoid monolithic `switch` or `if/else` ladders when introducing new types or behaviors; register new strategy classes or driver implementations instead.
- Leverage Laravel's Event/Listener pipeline to allow new behaviors to attach to domain events without altering the core action.

#### Frontend (React / TypeScript)
- Prefer **component composition** (using `children`, slots, and compound component patterns) over adding endless conditional flags and boolean props to existing components.
- Design extensible UI primitives that accept customizable sub-components or render functions.

---

### 3. Liskov Substitution Principle (LSP)
*Objects of a superclass should be replaceable with objects of its subclasses without breaking the application.*

#### Backend (PHP / Laravel)
- Ensure all concrete implementations of a Contract/Interface strictly conform to the expected return types, parameter types, and pre/post-conditions.
- Never throw unexpected runtime exceptions from an implementation that violate the interface's contract or silently ignore expected behaviors.
- Subclasses of base models or base actions must preserve parent behavior invariants.

#### Frontend (React / TypeScript)
- Component variants extending base HTML elements or design system primitives must satisfy standard base props (e.g., standard `ButtonProps` or `InputHTMLAttributes`) without omitting required handlers or breaking accessibility attributes.
- Custom hook replacements or polymorphic renderers must adhere to identical return signatures and lifecycle expectations.

---

### 4. Interface Segregation Principle (ISP)
*Clients should not be forced to depend upon interfaces or methods they do not use.*

#### Backend (PHP / Laravel)
- Prefer small, cohesive, role-oriented interfaces (e.g., `ShouldQueue`, `CanBeNotified`, `HasCoordinatesContract`, `ExportableContract`) over monolithic multi-method interfaces.
- Clients should only inject and depend on the specific contract methods they actually consume.

#### Frontend (React / TypeScript)
- Avoid passing bloated "God Objects" or entire multi-entity API responses down component trees when a component only needs a few fields.
- Define granular, explicit TypeScript interfaces for component props (e.g., `interface DispatchCardProps { id: string; status: DispatchStatus; destination: string; }`) rather than forcing components to accept the full database model type with 40 unused fields.

---

### 5. Dependency Inversion Principle (DIP)
*High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details; details should depend on abstractions.*

#### Backend (PHP / Laravel)
- Depend on **Contracts / Interfaces** rather than concrete implementations for external dependencies (e.g., SMS providers, payment gateways, external HR APIs, geocoders).
- Bind interfaces to implementations in Laravel Service Providers (`AppServiceProvider` or domain providers) using the IoC Container.
- Inject dependencies through constructors or method injection rather than using `new ConcreteService()` or direct global static calls inside domain logic.

#### Frontend (React / TypeScript)
- Decouple components from concrete global singletons by providing dependencies via React Context, custom hook arguments, or props.
- Define abstract client contracts for external services to simplify unit testing and mocking.

---

## Pragmatism Guidelines (When to Apply SOLID)

Apply SOLID when:
1. Building domain business logic, multi-step workflows, or service integrations.
2. Code is expected to grow, evolve, or support multiple variants/strategies.
3. Code requires automated unit/integration testing with mockable dependencies.
4. Refactoring large "God classes", bloated controllers, or massive React components (>300 lines).

Do NOT over-engineer when:
1. Writing simple CRUD operations or single-purpose standard Laravel resource controllers.
2. Creating trivial 5-line helper functions or basic stateless UI badges/icons.
3. Introducing abstract interfaces with only ever a single trivial implementation that adds unnecessary boilerplate without testability or architectural benefits.
