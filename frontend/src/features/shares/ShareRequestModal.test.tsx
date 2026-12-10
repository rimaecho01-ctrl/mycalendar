import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import {
  deferred,
  jsonResponse,
  makeShareRequest,
  ok,
  serverError,
  stubApi,
  validationFailed,
  type StubHandler,
} from '../../test-support/api-stub';
import {
  currentLocation,
  logSpies,
  renderApp,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

setupAppTestLifecycle();

const SENT = '공유 요청을 보냈습니다.';
type Handlers = Parameters<typeof stubApi>[0];

async function openModal(handlers: Handlers = {}, entry = '/shares/sent?share=new') {
  const stub = stubApi({ 'POST /share-requests': ok(makeShareRequest(), 201), ...handlers });
  const app = renderApp(entry);
  await screen.findByRole('dialog', { name: '공유 요청 보내기' });
  return { stub, app };
}

const inDialog = () => within(screen.getByRole('dialog', { name: '공유 요청 보내기' }));
const emailBox = () => inDialog().getByRole('textbox', { name: '상대 이메일' }) as HTMLInputElement;
const reasonBox = () =>
  inDialog().getByRole('textbox', { name: '요청 사유' }) as HTMLTextAreaElement;
const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const fill = (email: string, reason: string) => {
  setValue(emailBox(), email);
  setValue(reasonBox(), reason);
};
const sendButton = () =>
  inDialog().getByRole('button', { name: '요청 보내기' }) as HTMLButtonElement;
const send = () => fireEvent.click(sendButton());
const form = () => emailBox().closest('form') as HTMLFormElement;
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const closed = () => expect(screen.queryByRole('dialog', { name: '공유 요청 보내기' })).toBeNull();
const confirm = () => screen.queryByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' });

describe('열기·닫기', () => {
  test('FE-10 SC-14 보낸 요청의 [+ 공유 요청]이 ?share=new 로 모달을 열고 닫으면 URL 이 돌아온다', async () => {
    stubApi();
    renderApp('/shares/sent');
    fireEvent.click(await screen.findByRole('button', { name: '+ 공유 요청' }));
    await screen.findByRole('dialog', { name: '공유 요청 보내기' });
    expect(currentLocation()).toBe('/shares/sent?share=new');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    await waitFor(closed);
    expect(currentLocation()).toBe('/shares/sent');
  });

  test('FE-10 SCR-12 ?share 값이 new 가 아니면 열리지 않는다', async () => {
    stubApi();
    renderApp('/shares/sent?share=other');
    await screen.findByRole('heading', { level: 1, name: '공유' });
    closed();
  });

  test('FE-10 SCR-12 안내 문구·필수 라벨이 있고 이메일 입력에 자동완성 목록이 없다', async () => {
    await openModal();
    expect(
      inDialog().getByText(
        '상대가 승인하면 상대가 고른 카테고리의 일정을 읽기 전용으로 볼 수 있습니다.',
      ),
    ).toBeTruthy();
    expect(inDialog().getByText('0/200')).toBeTruthy();
    expect(emailBox().getAttribute('autocomplete')).toBe('off');
    expect(emailBox().getAttribute('list')).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('전송', () => {
  test('FE-10 FR-17 F-08 공백·대문자를 정규화해 보내고 토스트·닫힘·무효화·보낸 요청 갱신', async () => {
    const sent = makeShareRequest({ id: 300 });
    let created = false;
    const list: StubHandler = ({ query }) =>
      jsonResponse(200, { items: query.get('role') === 'requester' && created ? [sent] : [] });
    const { stub, app } = await openModal({
      'GET /share-requests': list,
      'POST /share-requests': () => {
        created = true;
        return jsonResponse(201, sent);
      },
    });
    fill(' Kim@Example.COM ', '  함께 보고 싶어요.  ');
    send();
    expect(await toast().findByText(SENT)).toBeTruthy();
    await waitFor(closed);
    expect(stub.calls('POST /share-requests')).toHaveLength(1);
    expect(stub.last('POST /share-requests')?.body).toEqual({
      ownerEmail: 'kim@example.com',
      reason: '함께 보고 싶어요.',
    });
    expect(app.invalidatedKeys()).toContainEqual(['share-requests']);
    const row = await screen.findByRole('listitem', { name: '김철수 (kim@example.com)' });
    expect(within(row).getByText('요청됨')).toBeTruthy();
    expect(currentLocation()).toBe('/shares/sent');
  });

  test('FE-10 BR-20 사유가 공백뿐이면 문구를 보이고 호출하지 않으며 이메일은 남는다', async () => {
    const { stub } = await openModal();
    fill('kim@example.com', '   ');
    send();
    expect(await inDialog().findByText('요청 사유를 입력해 주세요.')).toBeTruthy();
    expect(stub.count('POST /share-requests')).toBe(0);
    expect(emailBox().value).toBe('kim@example.com');
    expect(document.activeElement).toBe(reasonBox());
  });

  test('FE-10 PQ-08 이메일이 비면 문구와 함께 이메일로 포커스가 간다', async () => {
    const { stub } = await openModal();
    setValue(reasonBox(), '사유');
    send();
    expect(await inDialog().findByText('상대 이메일을 입력해 주세요.')).toBeTruthy();
    expect(document.activeElement).toBe(emailBox());
    expect(stub.count('POST /share-requests')).toBe(0);
  });

  test('FE-10 PQ-08 형식이 틀린 이메일은 형식 문구', async () => {
    const { stub } = await openModal();
    fill('abc', '사유');
    send();
    expect(await inDialog().findByText('올바른 이메일 형식이 아닙니다.')).toBeTruthy();
    expect(stub.count('POST /share-requests')).toBe(0);
  });

  test('FE-10 BR-20 이모지 사유: 200자는 200/200 정상, 201자는 초과 문구와 [요청 보내기] 비활성', async () => {
    const { stub } = await openModal();
    setValue(emailBox(), 'kim@example.com');
    setValue(reasonBox(), '😀'.repeat(200));
    expect(inDialog().getByText('200/200')).toBeTruthy();
    expect(sendButton().disabled).toBe(false);
    setValue(reasonBox(), '😀'.repeat(201));
    expect(inDialog().getByText('201/200')).toBeTruthy();
    expect(await inDialog().findByText('요청 사유는 200자 이하로 입력해 주세요.')).toBeTruthy();
    expect(sendButton().disabled).toBe(true);
    fireEvent.submit(form());
    expect(stub.count('POST /share-requests')).toBe(0);
  });

  test('FE-10 BR-20 이모지가 섞인 사유의 카운터는 화면에 보이는 글자 수', async () => {
    await openModal();
    setValue(reasonBox(), '가😀나');
    expect(inDialog().getByText('3/200')).toBeTruthy();
    setValue(reasonBox(), '👨‍👩‍👧🇰🇷');
    expect(inDialog().getByText('2/200')).toBeTruthy();
  });

  test('FE-10 BR-21 자기 자신 400 은 이메일 필드 오류이고 입력은 유지된다', async () => {
    await openModal({ 'POST /share-requests': serverError(400, 'SHARE_REQUEST_SELF') });
    fill('a@example.com', '사유');
    send();
    expect(await inDialog().findByText('자기 자신에게는 요청할 수 없습니다.')).toBeTruthy();
    expect(emailBox().value).toBe('a@example.com');
    expect(reasonBox().value).toBe('사유');
    expect(screen.queryByText('SERVER-MSG-XYZ')).toBeNull();
  });

  test('FE-10 PQ-08 404 USER_NOT_FOUND 는 사용자 없음 문구', async () => {
    await openModal({ 'POST /share-requests': serverError(404, 'USER_NOT_FOUND') });
    fill('none@example.com', '사유');
    send();
    expect(await inDialog().findByText('해당 사용자를 찾을 수 없습니다.')).toBeTruthy();
  });

  test('FE-10 서버 검증 실패(안전망)는 서버 reason 값으로 해당 필드 문구를 보인다', async () => {
    await openModal({
      'POST /share-requests': validationFailed([{ field: 'ownerEmail', reason: 'INVALID_FORMAT' }]),
    });
    fill('kim@example.com', '사유');
    send();
    expect(await inDialog().findByText('올바른 이메일 형식이 아닙니다.')).toBeTruthy();
  });

  test('FE-10 BR-22 409 중복은 문구와 [보낸 요청 보기] 링크이고 누르면 보낸 요청으로 가며 모달이 닫힌다', async () => {
    await openModal(
      { 'POST /share-requests': serverError(409, 'SHARE_REQUEST_DUPLICATE') },
      '/shares/manage?share=new',
    );
    fill('kim@example.com', '사유');
    send();
    const alert = await screen.findByText('이미 요청했거나 공유 중인 사용자입니다.');
    expect(alert).toBeTruthy();
    fireEvent.click(inDialog().getByRole('link', { name: '보낸 요청 보기' }));
    await waitFor(closed);
    expect(currentLocation()).toBe('/shares/sent');
  });

  test('FE-10 SCR-12 그 외 서버 오류는 상단 배너, 입력은 유지, 로그에 이메일·사유가 없다', async () => {
    await openModal({ 'POST /share-requests': serverError(500) });
    fill('kim@example.com', '비밀 사유');
    send();
    expect(
      await inDialog().findByText('요청을 보내지 못했습니다. 다시 시도해 주세요.'),
    ).toBeTruthy();
    expect(emailBox().value).toBe('kim@example.com');
    expect(reasonBox().value).toBe('비밀 사유');
    expect(logSpies.warn).toHaveBeenCalled();
    expect(JSON.stringify(logSpies.warn.mock.calls)).not.toMatch(/kim@|비밀 사유|SERVER-MSG/);
    expect(JSON.stringify(logSpies.debug.mock.calls)).not.toMatch(/kim@|비밀 사유/);
    expect(sendButton().disabled).toBe(false);
  });

  test('FE-10 NFR-06 전송 중에는 버튼이 비활성·aria-busy 이고 Enter 를 연타해도 POST 는 1회', async () => {
    const d = deferred();
    const { stub } = await openModal({ 'POST /share-requests': () => d.promise });
    fill('kim@example.com', '사유');
    fireEvent.submit(form());
    fireEvent.submit(form());
    fireEvent.submit(form());
    await waitFor(() => expect(sendButton().getAttribute('aria-busy')).toBe('true'));
    expect(sendButton().disabled).toBe(true);
    expect(stub.count('POST /share-requests')).toBe(1);
    d.resolve(jsonResponse(201, makeShareRequest()));
    await waitFor(closed);
    expect(stub.count('POST /share-requests')).toBe(1);
  });

  test('FE-10 NFR-06 전송 중 [취소]·Esc 는 닫지 않는다', async () => {
    const d = deferred();
    await openModal({ 'POST /share-requests': () => d.promise });
    fill('kim@example.com', '사유');
    send();
    await waitFor(() => expect(sendButton().disabled).toBe(true));
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: '공유 요청 보내기' })).toBeTruthy();
    expect(confirm()).toBeNull();
    d.resolve(jsonResponse(201, makeShareRequest()));
    await waitFor(closed);
  });
});

describe('작성 중 닫기 (D-06)', () => {
  test('FE-10 D-06 입력이 없으면 확인 없이 닫힌다', async () => {
    await openModal();
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    await waitFor(closed);
    expect(confirm()).toBeNull();
  });

  test('FE-10 D-06 입력 후 [취소] → 확인, [계속 작성]이면 유지, [닫기]면 닫힌다', async () => {
    const { stub } = await openModal();
    fill('kim@example.com', '사유');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    const dialog = await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' });
    expect(within(dialog).getByText('닫으면 입력한 내용이 저장되지 않습니다.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '계속 작성' }));
    await waitFor(() => expect(confirm()).toBeNull());
    expect(emailBox().value).toBe('kim@example.com');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
      ).getByRole('button', { name: '닫기' }),
    );
    await waitFor(closed);
    expect(stub.count('POST /share-requests')).toBe(0);
  });

  test('FE-10 D-06 ×(닫기)와 Esc 도 확인을 거친다', async () => {
    await openModal();
    setValue(reasonBox(), '사유');
    fireEvent.click(inDialog().getByRole('button', { name: '닫기' }));
    fireEvent.click(
      within(
        await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
      ).getByRole('button', { name: '계속 작성' }),
    );
    await waitFor(() => expect(confirm()).toBeNull());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(
      await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
    ).toBeTruthy();
  });
});
