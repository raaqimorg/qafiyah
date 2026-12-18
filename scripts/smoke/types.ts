import type { Host, SurfaceName } from './surfaces';
import type { Result } from 'effect';

export type Expectation = 'ok' | 'client-error' | 'not-found' | 'healthy';

export type WireHead = { readonly status: number; readonly headers: Headers };

export type BodyCheck = (body: string, res: WireHead) => Result.Result<void, string>;

export type Check = {
  readonly name: string;
  readonly run: (body: string, res: WireHead) => Result.Result<void, string>;
};

export type Probe = {
  readonly url: string;
  readonly note: string;
  readonly expect?: Expectation;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly redirect?: 'manual' | 'follow';
  readonly check?: BodyCheck;
  readonly checks?: readonly Check[];
  readonly host?: Host;
  readonly devOnly?: boolean;
  readonly prodOnly?: boolean;
  readonly surfaces?: readonly SurfaceName[];
  readonly anonymousClient?: boolean;
  readonly apiKey?: string | undefined;
};

export type RequestBurst = {
  readonly note: string;
  readonly url: string;
  readonly count: number;
};

export type LimitBurst = RequestBurst & {
  readonly verifiedBot: boolean;
  readonly expect: 'limited' | 'unlimited';
};

export type Suite = {
  readonly name: string;
  readonly probes: readonly Probe[];
  readonly serial?: boolean;
};
