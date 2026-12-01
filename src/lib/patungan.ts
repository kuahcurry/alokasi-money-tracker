export interface PatunganSplit {
  total: number;
  people: number;
  myShare: number;
  othersShare: number;
  perFriend: number;
}

export function computePatunganSplit(
  totalAmount: number,
  peopleCount: number
): PatunganSplit {
  const total = Math.max(0, Math.round(totalAmount));
  const people = Math.max(2, Math.min(50, Math.round(peopleCount)));
  const myShare = total > 0 ? Math.round(total / people) : 0;
  const othersShare = Math.max(0, total - myShare);
  const perFriend = Math.round(othersShare / (people - 1));

  return {
    total,
    people,
    myShare,
    othersShare,
    perFriend,
  };
}
