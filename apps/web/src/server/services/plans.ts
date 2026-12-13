export const PLANS = [
  { id: "community", name: "Community", price: 0, blurb: "The open spec, core library, CLI, GitHub Action and this self-hosted dashboard.", features: ["Unlimited local capsules", "Offline verify and restore", "Ed25519-signed checkpoints", "Apache-2.0"] },
  { id: "pro", name: "Pro", price: 49, blurb: "Hosted capsule registry for one team's agents.", features: ["50 GB deduplicated storage", "Cross-provider handoff links", "30-day checkpoint history", "Email support"] },
  { id: "team", name: "Team", price: 149, blurb: "For teams running long agent tasks across sandboxes.", features: ["250 GB storage", "Pinned signing keys per provider", "1-year history, audit export", "SSO"] },
  { id: "scale", name: "Scale", price: 399, blurb: "For platforms that hand tasks between many sandboxes.", features: ["1 TB storage", "Retention policies", "3-year history", "Priority support"] }
] as const;
