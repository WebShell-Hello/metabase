import { Api } from "metabase/api/api";
import { idTag, invalidateTags } from "metabase/api/tags";
import type { User, UserId } from "metabase-types/api";

export const currentUserApi = Api.injectEndpoints({
  endpoints: (builder) => ({
    getCurrentUser: builder.query<User, void>({
      query: () => ({
        method: "GET",
        url: "/api/user/current",
      }),
      providesTags: (user) => (user ? [idTag("current-user", user.id)] : []),
      // Don't garbage-collect the current user from the cache
      // since it's used in many places and we don't want to refetch it unnecessarily.
      keepUnusedDataFor: Infinity,
    }),
    updateUserModalQbnewb: builder.mutation<void, UserId>({
      query: (id) => ({
        method: "PUT",
        url: `/api/user/${id}/modal/qbnewb`,
      }),
      invalidatesTags: (_, error, id) =>
        invalidateTags(error, [idTag("user", id), idTag("current-user", id)]),
    }),
  }),
});

export const loadCurrentUser = () =>
  currentUserApi.endpoints.getCurrentUser.initiate();

export const refetchCurrentUser = () =>
  currentUserApi.endpoints.getCurrentUser.initiate(undefined, {
    forceRefetch: true,
  });

export const { useGetCurrentUserQuery, useLazyGetCurrentUserQuery } =
  currentUserApi;
