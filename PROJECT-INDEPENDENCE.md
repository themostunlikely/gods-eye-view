# Project Independence and External-Service Boundaries

**Owner decision:** Odin SCP / Odin-Thor / God's Eye View is to remain independently owned and operated. The project owner has explicitly excluded Apple from the architecture and project integrations.

## Explicit Apple exclusion

Do not add Apple in any way. This includes Apple Maps, MapKit, Apple SDKs, APIs, services, tokens, developer accounts, dependencies, integrations, data sharing, or indirect/embedded use. Do not create a substitute route that introduces Apple services under another name. This is a project-boundary and independence decision, not an allegation that Apple compromised the project.

Public globe PR #5, which proposed an Apple Maps reference view, was closed unmerged on 2026-12-24 at the owner's direction. It must not be reopened or reimplemented unless the owner explicitly reverses this decision.

## External dependencies generally

- Prefer existing project infrastructure and open, public data sources when they meet the need.
- Do not add a new provider, SDK, tracker, account requirement, token, permission, or data-sharing path without explicit owner approval after reviewing necessity, security, privacy, licensing, cost, and operational lock-in.
- A third-party service must never silently become a required dependency for the core model or public globe.
- Keep the existing Cesium globe and approved open geographic data approach. Reference layers must not alter Odin-Thor geometry or model calculations.
- Record the provenance and purpose of every accepted external dependency. Preserve an exit path where practical.

## Contributor instruction

This policy applies to all contributors, branches, pull requests, automation, deployment workflows, and future architecture proposals. If a proposed change conflicts with it, stop and ask the owner rather than implementing a workaround.
