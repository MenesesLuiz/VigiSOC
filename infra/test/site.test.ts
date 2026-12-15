import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { buildStack } from './helpers.js';

const { stack } = buildStack();
const template = Template.fromStack(stack);
const site = stack.resolve(stack.site.url) as unknown;

describe('Site', () => {
  it('has no Git repository connected: the page is published by hand', () => {
    template.hasResourceProperties('AWS::Amplify::App', { Name: 'vigisoc', Platform: 'WEB' });
    const [app] = Object.values(template.findResources('AWS::Amplify::App')) as {
      Properties: Record<string, unknown>;
    }[];
    expect(app?.Properties.Repository).toBeUndefined();
  });

  it('sends the security headers on every file', () => {
    template.hasResourceProperties('AWS::Amplify::App', {
      CustomHeaders: Match.stringLikeRegexp(
        'Strict-Transport-Security[\\s\\S]*nosniff[\\s\\S]*DENY',
      ),
    });
  });

  it('is a sign-in return address and an allowed API origin', () => {
    const [cliente] = Object.values(template.findResources('AWS::Cognito::UserPoolClient')) as {
      Properties: { CallbackURLs: unknown[]; LogoutURLs: unknown[] };
    }[];
    const comBarra = stack.resolve(`${stack.site.url}/`) as unknown;
    expect(cliente?.Properties.CallbackURLs).toContainEqual(comBarra);
    expect(cliente?.Properties.LogoutURLs).toContainEqual(comBarra);
    template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      Description: 'VigiSOC buyer (invited users only)',
      CorsConfiguration: Match.objectLike({ AllowOrigins: ['http://localhost:5173', site] }),
    });
  });
});
