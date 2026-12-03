# Archived prototypes

The release cleanup removes unused, undeployed integrations, payment-provider
webhooks, API endpoints and canned AI responses from the working tree. They were
not available product features. The manual sales, budgeting, receipt, template and
calendar workflows remain supported.

For historical reference, their last source is preserved in Git:

- [Edge Function prototypes](https://github.com/raavin/Flow/tree/50cf18df14ec2ca47001ac01087d9ea668e5e2bc/supabase/functions)
- [Canned AI responses](https://github.com/raavin/Flow/blob/50cf18df14ec2ca47001ac01087d9ea668e5e2bc/apps/web/src/lib/ai.ts)
- [Integration client](https://github.com/raavin/Flow/blob/50cf18df14ec2ca47001ac01087d9ea668e5e2bc/apps/web/src/lib/integrations.ts)

Do not redeploy these files as working integrations. The associated database
tables and historical migrations remain for continuity, but client grants and
unused token/key creation RPCs are disabled. There were no connected accounts,
API keys, webhook endpoints or deliveries at cleanup. Sellerless sample listings
are unpublished, not deleted.

Future work stays in [Integrations](integrations-plan.md),
[OpenRouter](openrouter-ai-plan.md) and [Marketplace](plans/marketplace.md).
