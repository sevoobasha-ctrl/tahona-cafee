import React from 'react';
import type { AppState } from '../core/types';
import { AskDataCard } from './AskDataCard';
import { Icon3D } from './Icon3D';

interface AskDataViewProps {
  state: AppState;
  onError: (msg: string) => void;
}

export function AskDataView({ state, onError }: AskDataViewProps) {
  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5">
          <Icon3D name="ai_chip" size={28} />
          <span>اسأل بياناتك</span>
        </h1>
        <p className="text-sm text-[#BBA994]">
          اسأل أي سؤال بسيط عن مخزونك، مبيعاتك، أو الهالك وهيرد عليك فورًا من أرقام الكافية.
        </p>
      </div>
      <AskDataCard state={state} onError={onError} />
    </div>
  );
}
