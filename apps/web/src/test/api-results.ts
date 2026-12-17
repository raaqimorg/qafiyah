export function ok<T>(body: T) {
  return { data: body, error: undefined, response: new Response(null, { status: 200 }) };
}

export function okInLocale<T>(body: T, locale: string) {
  return {
    data: body,
    error: undefined,
    response: new Response(null, { status: 200, headers: { 'Content-Language': locale } }),
  };
}

export function failure(status: number) {
  return {
    data: undefined,
    error: { status, title: 'error' },
    response: new Response(null, { status }),
  };
}
