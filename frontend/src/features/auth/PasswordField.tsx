import { useState } from 'react';
import TextField from '../../components/TextField.tsx';

type Props = Omit<Parameters<typeof TextField>[0], 'type' | 'action'>;

export default function PasswordField(props: Props) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...props}
      type={shown ? 'text' : 'password'}
      action={
        <button type="button" onClick={() => setShown((v) => !v)}>
          {shown ? '숨기기' : '보기'}
        </button>
      }
    />
  );
}
