import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { buildStack } from './helpers.js';

const { stack } = buildStack();
const template = Template.fromStack(stack);
const idDe = (tipo: string, props: object) => Object.keys(template.findResources(tipo, props))[0];

describe('access', () => {
  it('is invite-only', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    });
  });

  it('uses a public client with the authorization code flow only', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
      AllowedOAuthFlows: ['code'],
      ExplicitAuthFlows: ['ALLOW_REFRESH_TOKEN_AUTH'],
    });
  });
});

describe('BuyerApi', () => {
  it('asks every route for an access token with the triage scope', () => {
    const api = idDe('AWS::ApiGatewayV2::Api', {
      Properties: { Description: 'VigiSOC buyer (invited users only)' },
    });
    const rotas = Object.values(
      template.findResources('AWS::ApiGatewayV2::Route', { Properties: { ApiId: { Ref: api } } }),
    ) as { Properties: Record<string, unknown> }[];
    expect(rotas.map((r) => r.Properties.RouteKey).sort()).toEqual([
      'GET /config',
      'GET /tarefas/{id}',
      'POST /tarefas',
      'PUT /config',
    ]);
    for (const { Properties } of rotas) {
      expect(Properties).toMatchObject({
        AuthorizationType: 'JWT',
        AuthorizationScopes: ['vigisoc/triagem'],
      });
    }
  });

  it('gives the cap writer no wallet, no model and no task items', () => {
    const role = idDe('AWS::IAM::Role', {
      Properties: { Description: Match.stringLikeRegexp('^VigiSOC caps') },
    });
    const politicas = JSON.stringify(
      template.findResources('AWS::IAM::Policy', { Properties: { Roles: [{ Ref: role }] } }),
    );
    expect(politicas).toContain('"dynamodb:LeadingKeys":["CONFIG"]');
    expect(politicas).not.toMatch(/kms:|bedrock:|TAREFA/);
  });
});
