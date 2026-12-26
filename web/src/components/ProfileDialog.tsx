import { useQueryClient } from '@tanstack/react-query';
import type { CurrentUser, Profile } from '@driftline/shared';
import { changeProfile } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { Avatar } from './Avatar';
import { NameForm } from './NameForm';
import { PictureField } from './PictureField';
import { Dialog } from './ui/Dialog';

type Props = { user: CurrentUser; open: boolean; onOpenChange: (open: boolean) => void };

export function ProfileDialog({ user, open, onOpenChange }: Props) {
  const queryClient = useQueryClient();

  async function save(change: Profile) {
    await changeProfile(change);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.currentUser }),
      // You are in the member lists too.
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
    ]);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Your profile"
      description="People in your workspaces see your name, email and photo."
    >
      <div className="mt-6 flex flex-col gap-5">
        <PictureField
          name="photo"
          picture={<Avatar name={user.name} image={user.image} className="size-16 text-xl" />}
          isSet={user.image !== null}
          fit="crop"
          onSave={(image) => save({ image })}
        />
        <div className="border-t border-line pt-5">
          <NameForm
            label="Your name"
            autoComplete="name"
            savedName={user.name}
            onSave={(name) => save({ name })}
          />
        </div>
        <div className="border-t border-line pt-5">
          <h3 className="font-medium">Email</h3>
          <p className="mt-1 wrap-anywhere text-muted">{user.email}</p>
        </div>
      </div>
    </Dialog>
  );
}
