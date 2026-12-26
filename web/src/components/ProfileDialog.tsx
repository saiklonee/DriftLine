import { useQueryClient } from '@tanstack/react-query';
import type { CurrentUser } from '@driftline/shared';
import { changePhoto } from '../lib/api';
import { queryKeys } from '../lib/queries';
import { Avatar } from './Avatar';
import { PictureField } from './PictureField';
import { Dialog } from './ui/Dialog';

type Props = { user: CurrentUser; open: boolean; onOpenChange: (open: boolean) => void };

export function ProfileDialog({ user, open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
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
          onSave={async (image) => {
            await changePhoto(image);
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: queryKeys.currentUser }),
              // Your face is in the member lists too.
              queryClient.invalidateQueries({ queryKey: queryKeys.workspaces }),
            ]);
          }}
        />
        <div className="border-t border-line pt-4">
          <p className="font-medium wrap-anywhere">{user.name}</p>
          <p className="wrap-anywhere text-muted">{user.email}</p>
        </div>
      </div>
    </Dialog>
  );
}
