import React from 'react';

const STEPS = [
  {
    number: '1.',
    title: 'Pick Robux & Username',
    body: 'Choose a Robux pack or type any custom amount up to live stock, then enter your Roblox username.',
  },
  {
    number: '2.',
    title: 'Pay & Send Receipt',
    body: 'Send your payment via GCash or BNB / USDT (BEP20) and upload your Ref #, TxID, or screenshot right here.',
  },
  {
    number: '3.',
    title: 'Sent via Robux Plus',
    body: 'Once checked, your Robux is delivered straight to your Roblox account.',
  },
];

export const HowItWorks: React.FC = () => {
  return (
    <section id="how-it-works" className="py-10 bg-[#191B1F] border-t border-[#393B3D]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <h2 className="text-lg font-bold tracking-tight text-white mb-5">
          How Delivery Works
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {STEPS.map((step) => (
            <div
              key={step.number}
              className="rounded-lg bg-[#232527] border border-[#393B3D] p-4"
            >
              <p className="text-sm font-semibold text-white mb-1">
                <span className="text-[#F5B731] font-mono mr-1.5">{step.number}</span>
                {step.title}
              </p>
              <p className="text-xs text-zinc-400 leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
